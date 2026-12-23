// Tìm/thay có điều kiện → sinh đề xuất để duyệt.
import { narrationSpans, quoteSpans, type Span } from '../dialogue/quotes';
import { layerGroups } from '../project/groups';
import type { ChapterAnalysis } from '../pronoun/proposals';
import { escapeRegExp, matchCase } from '../text';
import type { Chapter, Edit, Proposal, QuoteAttr } from '../types';

export interface ReplaceSpec {
  find: string;
  replace: string;
  regex: boolean;
  caseSensitive: boolean;
  wholeWord: boolean;
  /** Giữ kiểu hoa/thường của từ gốc (Ngươi → Huynh). */
  keepCase: boolean;
  scope: 'all' | 'dialogue' | 'narration';
  /** Chỉ trong thoại của người nói / tới người nghe này (cần scope = dialogue). */
  speaker?: string;
  listener?: string;
  label?: string;
}

export function buildFindRegex(spec: ReplaceSpec): { re: RegExp; inner: RegExp } {
  const src = spec.regex ? spec.find : escapeRegExp(spec.find);
  const flags = 'u' + (spec.caseSensitive ? '' : 'i');
  const body = spec.wholeWord ? `(?<![\\p{L}\\p{M}\\p{N}])(?:${src})(?![\\p{L}\\p{M}\\p{N}])` : src;
  return { re: new RegExp(body, 'g' + flags), inner: new RegExp(`^(?:${src})$`, flags) };
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

export interface FindHit {
  ch: number;
  seg: number;
  layer: string;
  s: number;
  e: number;
  text: string;
}

/** Tìm trong một lớp bất kỳ (kể cả raw) — dùng cho tìm kiếm toàn truyện. */
export function findInChapter(ch: Chapter, layer: string, spec: ReplaceSpec, limit = 2000): FindHit[] {
  const { re } = buildFindRegex(spec);
  const hits: FindHit[] = [];
  for (let i = 0; i < ch.segs.length && hits.length < limit; i++) {
    const text = layer === 'raw' ? ch.segs[i].raw : (ch.segs[i].t[layer] ?? '');
    if (!text) continue;
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) && hits.length < limit) {
      if (!m[0]) {
        re.lastIndex++;
        continue;
      }
      hits.push({ ch: ch.id, seg: i, layer, s: m.index, e: m.index + m[0].length, text });
    }
  }
  return hits;
}

export function replaceProposals(ch: Chapter, layer: string, spec: ReplaceSpec, an?: ChapterAnalysis): Proposal[] {
  if (!spec.find) return [];
  const { re, inner } = buildFindRegex(spec);
  const out: Proposal[] = [];
  const label = spec.label || `${spec.find} → ${spec.replace}`;
  for (const g of layerGroups(ch, layer)) {
    const text = g.text;
    if (!text) continue;
    let spans: Span[] | null = null;
    if (spec.scope !== 'all') {
      const quotes = quoteSpans(text);
      if (spec.scope === 'narration') spans = narrationSpans(text, quotes);
      else {
        spans = quotes;
        if ((spec.speaker || spec.listener) && an) {
          const attrs: QuoteAttr[] = [];
          for (const si of g.idx) attrs.push(...an.paras[si].attrs);
          if (attrs.length !== quotes.length) continue;
          spans = quotes.filter(
            (_, k) => (!spec.speaker || attrs[k][0] === spec.speaker) && (!spec.listener || attrs[k][1] === spec.listener),
          );
        }
      }
      if (!spans.length) continue;
    }
    const edits: Edit[] = [];
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      if (!m[0]) {
        re.lastIndex++;
        continue;
      }
      const s = m.index;
      const e = s + m[0].length;
      if (spans && !spans.some((sp) => s >= sp.s && e <= sp.e)) continue;
      let n = spec.regex ? m[0].replace(inner, spec.replace) : spec.replace;
      if (spec.keepCase) n = matchCase(m[0], n);
      if (n !== m[0]) edits.push({ s, e, o: m[0], n });
    }
    if (!edits.length) continue;
    const key = `r:${hash(label + edits.map((e) => e.s + e.o).join('|'))}`;
    out.push({ id: `${ch.id}-${g.i}-${key}`, ch: ch.id, seg: g.i, layer, kind: 'replace', rule: label, conf: 3, edits, before: text, key });
  }
  return out;
}
