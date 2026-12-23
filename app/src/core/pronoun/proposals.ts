// Sinh đề xuất đổi xưng hô theo cặp nhân vật và đại từ ngôi ba cố định.
import { attributeChapter, CharIndex, type ParaAttr } from '../dialogue/attribute';
import { narrationSpans, quoteSpans, type Span } from '../dialogue/quotes';
import { hasSecondPerson, thirdPersons } from '../lang/lang';
import { layerGroups } from '../project/groups';
import { matchCase, wordRegex } from '../text';
import type { AddressRule, Chapter, Character, Edit, Proposal, QuoteAttr } from '../types';

const PLURAL_BEFORE = /(?:^|[^\p{L}])(các|bọn|tụi|lũ|chúng|đám|mấy|hai|ba|bầy|nhóm)\s+$/iu;

/** Từ đứng sau "y" cho thấy đó không phải đại từ (y phục, y như, y thuật...). */
const Y_NEXT = new Set(
  'phục như hệt nguyên sư thuật quán tu giả dược bào sam án lệnh chang tá học tế đức lý viện quan đạo thư kinh phổ sĩ vật trang giáp sinh khoa cụ theo hẹn lời ước chỉ'.split(' '),
);
const Y_PREV = new Set('chuẩn lương thần danh bạch hồng thanh hắc tử cẩm pháp tăng khoác nội ngoại thượng hạ trường đoản thiết bố'.split(' '));

function isPronounY(text: string, s: number, e: number): boolean {
  const next = /^\s+([\p{L}]+)/u.exec(text.slice(e));
  if (next && Y_NEXT.has(next[1].toLowerCase())) return false;
  const prev = /([\p{L}]+)\s+$/u.exec(text.slice(Math.max(0, s - 20), s));
  if (prev && Y_PREV.has(prev[1].toLowerCase())) return false;
  return true;
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export interface ChapterAnalysis {
  /** Kết quả gán theo từng đoạn raw. */
  paras: ParaAttr[];
}

export function analyzeChapter(ch: Chapter, idx: CharIndex): ChapterAnalysis {
  return {
    paras: attributeChapter(
      ch.segs.map((s) => s.raw),
      idx,
      ch.segs.map((s) => s.an?.q),
    ),
  };
}

function ruleFor(rules: AddressRule[], sp: string, li: string, chNo: number): AddressRule | undefined {
  return rules.find(
    (r) =>
      r.enabled &&
      r.speaker === sp &&
      r.listener === li &&
      (r.chFrom === undefined || chNo >= r.chFrom) &&
      (r.chTo === undefined || chNo <= r.chTo),
  );
}

function collectEdits(text: string, span: Span, from: string[], to: string, edits: Edit[], skipPlural: boolean) {
  if (!from.length || !to) return;
  const re = wordRegex(from);
  re.lastIndex = span.s;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && m.index < span.e) {
    const s = m.index;
    const e = s + m[0].length;
    if (e > span.e) break;
    if (m[0].toLowerCase() === to.toLowerCase()) continue;
    if (skipPlural && PLURAL_BEFORE.test(text.slice(Math.max(0, s - 12), s))) continue;
    if (m[0].toLowerCase() === 'y' && !isPronounY(text, s, e)) continue;
    edits.push({ s, e, o: m[0], n: matchCase(m[0], to) });
  }
}

/** Đề xuất đổi xưng hô trong lời thoại theo bảng xưng hô có hướng. */
export function addressProposals(
  ch: Chapter,
  layer: string,
  chars: Character[],
  rules: AddressRule[],
  an: ChapterAnalysis = analyzeChapter(ch, new CharIndex(chars)),
): Proposal[] {
  const out: Proposal[] = [];
  const name = (id: string) => chars.find((c) => c.id === id)?.vi ?? id;
  for (const g of layerGroups(ch, layer)) {
    const text = g.text;
    if (!text) continue;
    // Gom lời thoại raw của cả nhóm theo thứ tự.
    const rawQuotes: Array<{ attr: QuoteAttr; text: string }> = [];
    for (const si of g.idx) {
      const pa = an.paras[si];
      const raw = ch.segs[si].raw;
      pa.quotes.forEach((q, k) => rawQuotes.push({ attr: pa.attrs[k], text: raw.slice(q.s, q.e) }));
    }
    if (!rawQuotes.length) continue;
    const viQuotes = quoteSpans(text);
    if (!viQuotes.length) continue;
    const paired = viQuotes.length === rawQuotes.length;
    const uniform =
      rawQuotes.every((q) => q.attr[0] === rawQuotes[0].attr[0] && q.attr[1] === rawQuotes[0].attr[1]) &&
      !!rawQuotes[0].attr[0];
    if (!paired && !uniform) continue;

    // Một đề xuất cho mỗi cặp người nói → người nghe trong đoạn.
    const byRule = new Map<string, { rule: AddressRule; edits: Edit[]; conf: number; has2nd: boolean }>();
    viQuotes.forEach((vq, k) => {
      const rq = paired ? rawQuotes[k] : rawQuotes[0];
      const [sp, li, conf] = rq.attr;
      if (!sp || !li) return;
      const rule = ruleFor(rules, sp, li, ch.id);
      if (!rule) return;
      const edits: Edit[] = [];
      collectEdits(text, vq, rule.otherFrom, rule.other, edits, true);
      collectEdits(text, vq, rule.selfFrom, rule.self, edits, true);
      if (!edits.length) return;
      const rawText = paired ? rq.text : rawQuotes.map((q) => q.text).join('');
      const has2nd = hasSecondPerson(rawText);
      const entry = byRule.get(rule.id) ?? { rule, edits: [], conf: 3, has2nd: false };
      entry.edits.push(...edits);
      entry.conf = Math.min(entry.conf, paired ? conf : Math.min(conf, 2));
      entry.has2nd = entry.has2nd || has2nd;
      byRule.set(rule.id, entry);
    });
    for (const { rule, edits, conf, has2nd } of byRule.values()) {
      edits.sort((a, b) => a.s - b.s);
      const key = `a:${rule.id}:${hash(edits.map((e) => e.o + '>' + e.n).join('|') + ch.segs[g.i].raw.slice(0, 40))}`;
      if (ch.segs[g.i].skip?.includes(key)) continue;
      out.push({
        id: `${ch.id}-${g.i}-${key}`,
        ch: ch.id,
        seg: g.i,
        layer,
        kind: 'address',
        rule: `${name(rule.speaker)} → ${name(rule.listener)}`,
        conf: Math.max(1, has2nd ? conf : Math.min(conf, 1)),
        edits,
        before: text,
        info: has2nd ? undefined : 'raw không có đại từ ngôi hai trong lời thoại này',
        key,
      });
    }
  }
  return out;
}

/** Đề xuất đưa đại từ ngôi ba trong lời kể về đại từ cố định của nhân vật. */
export function thirdPersonProposals(
  ch: Chapter,
  layer: string,
  chars: Character[],
  extraPool: string[] = [],
  an?: ChapterAnalysis,
): Proposal[] {
  const idx = new CharIndex(chars);
  const analysis = an ?? analyzeChapter(ch, idx);
  const tracked = chars.filter((c) => c.third);
  if (!tracked.length) return [];
  const pool = [...new Set([...tracked.map((c) => c.third.toLowerCase()), ...extraPool.map((s) => s.toLowerCase())])];
  const poolRe = wordRegex(pool);
  const byId = idx.byId;
  const out: Proposal[] = [];
  let prevPresent: string[] = [];

  for (const g of layerGroups(ch, layer)) {
    // Nhân vật có mặt trong lời kể raw của nhóm.
    const present: string[] = [];
    const referents: string[] = [];
    /** Với từng 他 trong lời kể: true nếu đứng sau một tên nhân vật trong cùng vế câu (thường chỉ người khác). */
    const afterName: boolean[] = [];
    let hasAi = true;
    let zhCount = 0;
    for (const si of g.idx) {
      for (const id of analysis.paras[si].mentioned) if (!present.includes(id)) present.push(id);
      const raw = ch.segs[si].raw;
      let c = 0;
      for (const sp of narrationSpans(raw, analysis.paras[si].quotes)) {
        const part = raw.slice(sp.s, sp.e);
        const hits = idx.findZh(part);
        for (const m of thirdPersons(raw, sp.s, sp.e)) {
          c++;
          const at = m.s - sp.s;
          let clauseStart = at;
          while (clauseStart > 0 && !/[，。！？；,;…—.!?]/.test(part[clauseStart - 1])) clauseStart--;
          afterName.push(hits.some((h) => h.s >= clauseStart && h.e <= at) && part[at + 1] !== '的');
        }
      }
      zhCount += c;
      const r = ch.segs[si].an?.r;
      if (r && r.length === c) referents.push(...r);
      else if (c > 0) hasAi = false;
    }
    const text = g.text;
    const curPresent = present.slice();
    if (!text) {
      prevPresent = curPresent;
      continue;
    }
    // Các đại từ trong lời kể của bản dịch.
    const occ: Array<{ s: number; e: number; w: string }> = [];
    const viQuotes = quoteSpans(text);
    for (const sp of narrationSpans(text, viQuotes)) {
      poolRe.lastIndex = sp.s;
      let m: RegExpExecArray | null;
      while ((m = poolRe.exec(text)) && m.index < sp.e) {
        if (m[0].toLowerCase() === 'y' && !isPronounY(text, m.index, m.index + 1)) continue;
        occ.push({ s: m.index, e: m.index + m[0].length, w: m[0] });
      }
    }
    if (!occ.length) {
      prevPresent = curPresent;
      continue;
    }

    const edits: Edit[] = [];
    let conf = 0;
    let info = '';
    const want = (o: { s: number; e: number; w: string }, third: string) => {
      if (o.w.toLowerCase() !== third.toLowerCase()) edits.push({ s: o.s, e: o.e, o: o.w, n: matchCase(o.w, third) });
    };

    if (hasAi && zhCount > 0 && referents.length === zhCount) {
      const uniq = [...new Set(referents)];
      if (uniq.length === 1 && uniq[0] && byId.get(uniq[0])?.third) {
        for (const o of occ) want(o, byId.get(uniq[0])!.third);
        conf = 3;
        info = `AI: mọi đại từ ngôi ba chỉ ${byId.get(uniq[0])!.vi}`;
      } else if (occ.length === zhCount) {
        occ.forEach((o, k) => {
          const c = byId.get(referents[k]);
          if (c?.third) want(o, c.third);
        });
        conf = 2;
        info = 'AI: ghép theo thứ tự đại từ trong raw';
      }
    } else {
      const single = present.length === 1 ? byId.get(present[0]) : undefined;
      if (single?.third) {
        const alone = prevPresent.every((id) => id === single.id);
        const others = afterName.filter(Boolean).length;
        if (others && occ.length === afterName.length) {
          // 他 đứng sau tên của chính nhân vật trong cùng vế câu → chỉ người khác, để nguyên.
          occ.forEach((o, k) => {
            if (!afterName[k]) want(o, single.third);
          });
          conf = 2;
          info = `đoạn chỉ nhắc ${single.vi}; bỏ qua ${others} đại từ có vẻ chỉ người khác`;
        } else {
          for (const o of occ) want(o, single.third);
          conf = others ? 1 : alone && zhCount > 0 ? 3 : 2;
          info = others
            ? `đoạn chỉ nhắc ${single.vi} nhưng có đại từ có vẻ chỉ người khác`
            : alone
              ? `đoạn chỉ nhắc ${single.vi}`
              : `đoạn chỉ nhắc ${single.vi}, đoạn trước có người khác`;
        }
      } else if (present.length === 0 && prevPresent.length === 1 && byId.get(prevPresent[0])?.third) {
        const c = byId.get(prevPresent[0])!;
        for (const o of occ) want(o, c.third);
        conf = 1;
        info = `không nêu tên, đoạn trước chỉ nhắc ${c.vi}`;
      }
    }

    if (edits.length) {
      const key = `t:${hash(edits.map((e) => e.s + e.o + '>' + e.n).join('|') + ch.segs[g.i].raw.slice(0, 40))}`;
      if (!ch.segs[g.i].skip?.includes(key))
        out.push({
          id: `${ch.id}-${g.i}-${key}`,
          ch: ch.id,
          seg: g.i,
          layer,
          kind: 'third',
          rule: 'Ngôi ba: ' + [...new Set(edits.map((e) => `${e.o.toLowerCase()} → ${e.n.toLowerCase()}`))].join(', '),
          conf,
          edits,
          before: text,
          info,
          key,
        });
    }
    if (curPresent.length) prevPresent = curPresent;
  }
  return out;
}

/** Áp dụng các sửa đổi (không chồng lấn) vào văn bản; trả null nếu văn bản đã đổi khác. */
export function applyEdits(text: string, edits: Edit[]): string | null {
  const sorted = [...edits].sort((a, b) => b.s - a.s);
  let out = text;
  let lastStart = Infinity;
  for (const ed of sorted) {
    if (ed.e > lastStart) return null;
    if (out.slice(ed.s, ed.e) !== ed.o) return null;
    out = out.slice(0, ed.s) + ed.n + out.slice(ed.e);
    lastStart = ed.s;
  }
  return out;
}
