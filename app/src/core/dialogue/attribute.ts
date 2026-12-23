// Gán người nói / người nghe cho từng lời thoại trong raw bằng quy tắc.
import { hasForeign } from '../lang/lang';
import { escapeRegExp } from '../text';
import type { Character, QuoteAttr } from '../types';
import { narrationSpans, quoteSpans, type Span } from './quotes';

export interface CharHit {
  id: string;
  s: number;
  e: number;
}

export class CharIndex {
  readonly byId = new Map<string, Character>();
  private zhRe: RegExp | null = null;
  private zhMap = new Map<string, string>();
  private viRe: RegExp | null = null;
  private viMap = new Map<string, string>();

  constructor(public readonly chars: Character[]) {
    const zh: string[] = [];
    const vi: string[] = [];
    for (const c of chars) {
      this.byId.set(c.id, c);
      for (const z of c.zh)
        if (z && !this.zhMap.has(z)) {
          this.zhMap.set(z, c.id);
          zh.push(z);
        }
      for (const v of [c.vi, ...c.viAlt])
        if (v && !this.viMap.has(v.toLowerCase())) {
          this.viMap.set(v.toLowerCase(), c.id);
          vi.push(v);
        }
    }
    zh.sort((a, b) => b.length - a.length);
    vi.sort((a, b) => b.length - a.length);
    if (zh.length) // Tên chữ Latin phải trọn từ ("Al" không khớp trong "Also"); chữ Hán và Hangul viết liền nên chỉ cần chứa.
      this.zhRe = new RegExp(zh.map((z) => (hasForeign(z) ? escapeRegExp(z) : `(?<![\\p{L}\\p{N}])${escapeRegExp(z)}(?![\\p{L}\\p{N}])`)).join('|'), 'gu');
    if (vi.length)
      this.viRe = new RegExp(`(?<![\\p{L}\\p{N}])(?:${vi.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  }

  /** Các nhân vật xuất hiện trong bản gốc. */
  findZh(text: string, from = 0, to = text.length): CharHit[] {
    if (!this.zhRe) return [];
    const out: CharHit[] = [];
    this.zhRe.lastIndex = from;
    let m: RegExpExecArray | null;
    while ((m = this.zhRe.exec(text)) && m.index < to) {
      out.push({ id: this.zhMap.get(m[0])!, s: m.index, e: m.index + m[0].length });
    }
    return out;
  }

  findVi(text: string): CharHit[] {
    if (!this.viRe) return [];
    const out: CharHit[] = [];
    this.viRe.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = this.viRe.exec(text))) {
      out.push({ id: this.viMap.get(m[0].toLowerCase())!, s: m.index, e: m.index + m[0].length });
    }
    return out;
  }
}

export interface ParaAttr {
  quotes: Span[];
  attrs: QuoteAttr[];
  /** Nhân vật được nhắc tên trong lời kể. */
  mentioned: string[];
}

const SENT_END = /[。！？!?…]/;
/** Dấu chấm hết câu của tiếng Anh, tiếng Hàn (không tính "Mr.", "3.5"). */
const isEnd = (s: string, i: number) =>
  SENT_END.test(s[i]) || (s[i] === '.' && !/\S/.test(s[i + 1] ?? '') && /[\p{L}\p{N})\]"”’]/u.test(s[i - 1] ?? '') && !/(?:^|\W)(?:Mr|Mrs|Ms|Dr|St|Jr|Sr)$/.test(s.slice(0, i)));
/** Động từ dẫn thoại tiếng Anh đứng trước tên: "…" said Kael. */
const SAID = /^(?:said|says|asked|replied|answered|whispered|muttered|murmured|shouted|yelled|cried|called|added|continued|snapped|growled|hissed|sighed|laughed|demanded|began|agreed|repeated|explained|warned|went on)\s+$/i;
/** Lời dẫn mở đầu bằng đại từ ngôi ba, đã bỏ khoảng trắng và dấu câu. */
const PRONOUN_LEAD = /^(?:[他她]|(?:s?he)(?:said|asked|replied|answered|whispered|muttered|murmured|shouted|yelled|added|continued|snapped|growled|sighed|laughed|smiled|nodded)|그(?:녀|가|는))/i;

function lastSentence(s: string): string {
  let cut = -1;
  for (let i = s.length - 2; i >= 0; i--) {
    if (isEnd(s, i)) {
      cut = i;
      break;
    }
  }
  return s.slice(cut + 1);
}

function firstSentence(s: string): string {
  for (let i = 0; i < s.length; i++) if (isEnd(s, i)) return s.slice(0, i + 1);
  return s;
}

/**
 * Gán người nói/nghe cho mọi lời thoại của một chương.
 * `fixed[p]` (kết quả AI hoặc người dùng đã chốt) được ưu tiên và dùng để nuôi ngữ cảnh.
 */
export function attributeChapter(
  paras: string[],
  idx: CharIndex,
  fixed: (QuoteAttr[] | undefined)[] = [],
): ParaAttr[] {
  const out: ParaAttr[] = [];
  /** Lượt xuất hiện gần đây: [đoạn, nhân vật, có nói không]. */
  const recent: Array<[number, string, boolean]> = [];
  let lastSpeaker: string | null = null;
  let prevSpeaker: string | null = null;
  let lastSpeakPara = -99;

  const noteSpeaker = (p: number, id: string) => {
    if (id !== lastSpeaker) {
      prevSpeaker = lastSpeaker;
      lastSpeaker = id;
    }
    lastSpeakPara = p;
    recent.push([p, id, true]);
  };

  for (let p = 0; p < paras.length; p++) {
    const text = paras[p];
    const quotes = quoteSpans(text);
    const narr = narrationSpans(text, quotes);
    const mentionHits: CharHit[] = [];
    for (const sp of narr) mentionHits.push(...idx.findZh(text, sp.s, sp.e).filter((h) => h.e <= sp.e));
    const mentioned = [...new Set(mentionHits.map((h) => h.id))];

    const attrs: QuoteAttr[] = [];
    if (quotes.length) {
      const preset = fixed[p];
      let speaker: string | null = null;
      let conf = 0;

      if (!(preset && preset.length === quotes.length && preset.every((a) => a[0]))) {
        // a0) Lời dẫn kết thúc bằng dấu hai chấm: 谢翎说：“…”
        {
          const leadText = text.slice(0, Math.max(0, quotes[0].s - 1));
          if (/[：:]\s*$/.test(leadText)) {
            const sent = lastSentence(leadText);
            const hits = idx.findZh(sent);
            // Ưu tiên vế gần dấu hai chấm nhất có tên đứng đầu vế (chủ ngữ); không có thì lấy tên đầu câu.
            let pick = hits[0];
            for (let k = hits.length - 1; k >= 0; k--) {
              const before = sent[hits[k].s - 1];
              if (hits[k].s === 0 || before === '，' || before === ',' || before === '；' || before === ' ') {
                pick = hits[k];
                break;
              }
            }
            if (pick) {
              speaker = pick.id;
              conf = 3;
            }
          }
        }
        // a) Ngay sau lời thoại đầu là tên: “…”谢翎说
        for (let qi = 0; qi < quotes.length && !speaker; qi++) {
          const start = quotes[qi].e + 1;
          const end = qi + 1 < quotes.length ? quotes[qi + 1].s - 1 : text.length;
          const tail = text.slice(start, end);
          const lead = tail.match(/^[\s，,]*/)![0].length;
          const hit = idx.findZh(tail, 0, tail.length)[0];
          if (hit && (hit.s <= lead + 1 || SAID.test(tail.slice(lead, hit.s)))) {
            speaker = hit.id;
            conf = 3;
          }
        }
        // b) Lời dẫn trước lời thoại đầu: 郁魁理直气壮：“…”
        if (!speaker) {
          const leadText = text.slice(0, Math.max(0, quotes[0].s - 1));
          if (leadText.trim()) {
            const sent = lastSentence(leadText);
            const hit = idx.findZh(sent)[0];
            if (hit) {
              speaker = hit.id;
              conf = /[：:，,]\s*$/.test(leadText) ? 3 : 2;
            } else {
              const any = idx.findZh(leadText);
              if (any.length && new Set(any.map((h) => h.id)).size === 1) {
                speaker = any[0].id;
                conf = 2;
              }
            }
          }
        }
        // c) Tên trong câu đầu sau lời thoại cuối.
        if (!speaker) {
          const tail = firstSentence(text.slice(Math.min(text.length, quotes[quotes.length - 1].e + 1)));
          const hit = idx.findZh(tail)[0];
          if (hit) {
            speaker = hit.id;
            conf = 2;
          }
        }
        // d) Không có tên: luân phiên lượt thoại.
        if (!speaker && lastSpeaker && p - lastSpeakPara <= 3) {
          const narrText = narr.map((sp) => text.slice(sp.s, sp.e)).join('').replace(/[\s“”"：:，,。.]/g, '');
          // Chỉ luân phiên khi đoạn toàn lời thoại, hoặc lời kể mở đầu bằng 他/她 (không có tên người lạ).
          if (prevSpeaker && (narrText.length === 0 || PRONOUN_LEAD.test(narrText))) {
            speaker = prevSpeaker;
            conf = narrText.length === 0 ? 2 : 1;
          }
        }
      }

      const isVoc = (h: CharHit, q: Span) =>
        h.s === q.s || (/^(?:[，,！!？?]|(?:아|야|님| ?씨)[,.!?]|\.["”])/.test(text.slice(h.e, h.e + 3)) && /[，,。！？\s]/.test(text[h.s - 1] ?? ''));
      let paraVoc: string | null = null;
      if (speaker)
        for (const q of quotes) {
          const v = idx.findZh(text, q.s, q.e).find((h) => h.e <= q.e && h.id !== speaker && isVoc(h, q));
          if (v) {
            paraVoc = v.id;
            break;
          }
        }

      for (let qi = 0; qi < quotes.length; qi++) {
        const pre = preset && preset.length === quotes.length ? preset[qi] : undefined;
        if (pre && (pre[3] === 'u' || pre[3] === 'a') && pre[0]) {
          attrs.push(pre);
          continue;
        }
        let sp = speaker;
        let c = conf;
        let li: string | null = null;
        if (sp) {
          const q = quotes[qi];
          // Hô ngữ trong lời thoại.
          const inner = idx.findZh(text, q.s, q.e).filter((h) => h.e <= q.e && h.id !== sp);
          const voc = inner.find((h) => isVoc(h, q));
          const others = mentioned.filter((id) => id !== sp);
          if (voc) li = voc.id;
          else if (paraVoc) li = paraVoc;
          else if (others.length === 1) li = others[0];
          else {
            // Bạn thoại gần nhất trong cửa sổ 6 đoạn.
            const win = recent.filter(([rp, id]) => p - rp <= 6 && id !== sp);
            const ids = [...new Set(win.map((r) => r[1]))];
            if (others.length > 1) {
              const lastOf = [...win].reverse().find((r) => others.includes(r[1]));
              li = lastOf ? lastOf[1] : others[0];
              c = Math.min(c, 1);
            } else if (ids.length === 1) {
              li = ids[0];
              // Bạn thoại đã lên tiếng trong cửa sổ → tin cậy; chỉ được nhắc tên → vừa.
              if (!win.some((r) => r[2])) c = Math.min(c, 2);
            } else if (ids.length > 1) {
              const spk = [...win].reverse().find((r) => r[2]);
              li = spk ? spk[1] : win[win.length - 1][1];
              c = Math.min(c, 1);
            }
          }
          if (!li) c = Math.min(c, 1);
        }
        attrs.push([sp, li, sp ? c : 0, 'r']);
      }
      const spk = attrs.find((a) => a[0])?.[0];
      if (spk) noteSpeaker(p, spk);
    }
    for (const id of mentioned) recent.push([p, id, false]);
    while (recent.length && p - recent[0][0] > 8) recent.shift();
    out.push({ quotes, attrs, mentioned });
  }
  return out;
}
