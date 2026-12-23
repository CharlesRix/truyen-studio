// Engine dịch kiểu Quick Translator: khớp cụm dài nhất từ trái sang phải.
import { allMatches, firstMeaning, longest, meanings, type DictSet } from '../dict/dictset';
import { foreignHeading } from '../import/chapters';
import { lowerTitle, tokenizeEn } from '../lang/en';
import { tokenizeKo, tokenizeKoReading } from '../lang/ko';
import { capitalize, charLen, isHanAt } from '../text';
import { parseChineseNumber, parseDigits } from './numbers';
import { bestRule, LABELS, renderRule, type Capture, type RuleCtx } from './rules';

/** name: Names · rule: luật nhân · vp: VietPhrase · pn: Pronouns · hv: phiên âm · p: dấu câu · o: khác */
export type TokKind = 'name' | 'rule' | 'vp' | 'pn' | 'hv' | 'p' | 'o';

export interface Tok {
  /** Vị trí bắt đầu/kết thúc trong đoạn nguồn. */
  s: number;
  e: number;
  k: TokKind;
  /** Các nghĩa; phần tử đầu là nghĩa mặc định. */
  v: string[];
}

export interface EngineOptions {
  /** words: số viết bằng chữ (qua VietPhrase) · digits: số Ả Rập. */
  numberStyle: 'words' | 'digits';
  useRules: boolean;
  /** Names chung luôn thắng VietPhrase kể cả khi cụm VietPhrase dài hơn. */
  nameFirst: boolean;
}

export const DEFAULT_OPTIONS: EngineOptions = { numberStyle: 'words', useRules: true, nameFirst: false };

const PUNCT: Record<string, string> = {
  '，': ',', '。': '.', '、': ',', '：': ':', '；': ';', '！': '!', '？': '?',
  '“': '"', '”': '"', '‘': "'", '’': "'", '「': '"', '」': '"', '『': '"', '』': '"',
  '（': '(', '）': ')', '【': '[', '】': ']', '〔': '[', '〕': ']', '［': '[', '］': ']',
  '《': '«', '》': '»', '〈': '‹', '〉': '›', '～': '~', '．': '.', '％': '%', '·': '·', '•': '·',
};
const OPEN_SRC = new Set(['“', '‘', '「', '『', '（', '【', '〔', '［', '《', '〈', '(', '[', '{']);
const CLOSE_SRC = new Set(['”', '’', '」', '』', '）', '】', '〕', '］', '》', '〉', ')', ']', '}']);

const HEADING_RE = /^第([0-9０-９零〇一二两三四五六七八九十百千]{1,8})([章卷集节節幕回折])/;

function isAsciiWord(c: number): boolean {
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}
function isSpace(ch: string): boolean {
  return ch === ' ' || ch === '　' || ch === '\t' || ch === ' ' || ch === '\n' || ch === '\r';
}

/** Dấu câu tại i: độ dài trong nguồn và cách viết trong bản Việt. */
function punctAt(text: string, i: number): { len: number; v: string } {
  const run = (set: string, v: string) => {
    let j = i;
    while (j < text.length && set.includes(text[j])) j++;
    return { len: j - i, v };
  };
  if ('…⋯'.includes(text[i])) return run('…⋯', '...');
  if ('—─－–'.includes(text[i])) return run('—─－–', '—');
  const len = charLen(text, i);
  const c = text.substr(i, len);
  return { len, v: PUNCT[c] ?? c };
}

const EN_ONES = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const EN_TENS = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
/** "Twenty-One" → "21", "iv" → "IV", "12" → "12". */
function chapterNo(s: string): string {
  let n = 0;
  for (const w of s.toLowerCase().split(/[- ]/)) n += EN_ONES.indexOf(w) + 1 || (EN_TENS.includes(w) ? (EN_TENS.indexOf(w) + 2) * 10 : 0);
  return n ? String(n) : s.toUpperCase();
}

/** Tiêu đề chương tiếng Anh, tiếng Hàn: "제2장 마왕의 귀환" → "Chương 2: Sự trở về của Ma Vương". */
function headingToks(text: string, name: (from: number) => Tok[]): Tok[] | null {
  const h = foreignHeading(text.trim());
  if (!h) return null;
  const at = h.name ? text.lastIndexOf(h.name) : text.length;
  const start = text.length - text.trimStart().length;
  const label = h.part === 'no' ? 'Chương ' + chapterNo(h.no!) : h.part === 'pro' ? 'Mở đầu' : h.part === 'epi' ? 'Vĩ thanh' : 'Ngoại truyện';
  const rest = name(at);
  const i = rest.findIndex((t) => t.v[0]);
  if (i >= 0) rest[i] = { ...rest[i], v: rest[i].v.map(capitalize) };
  return [{ s: start, e: at, k: 'rule', v: [h.name ? label + ':' : label] }, ...rest];
}
/** Dịch phần đuôi của đoạn từ vị trí `from`, giữ nguyên toạ độ trong cả đoạn. */
const shift = (toks: Tok[], from: number): Tok[] => toks.map((t) => ({ ...t, s: t.s + from, e: t.e + from }));

export function tokenize(text: string, d: DictSet, opt: EngineOptions = DEFAULT_OPTIONS): Tok[] {
  if (d.lang !== 'zh') {
    const run = d.lang === 'en' ? tokenizeEn : tokenizeKo;
    const part = (from: number) => {
      const t = d.lang === 'en' ? lowerTitle(text.slice(from), d) : text.slice(from);
      return shift(run(t, d, (i) => punctAt(t, i)), from);
    };
    return headingToks(text, part) ?? run(text, d, (i) => punctAt(text, i));
  }
  const toks: Tok[] = [];
  const n = text.length;
  const ctx: RuleCtx = {
    dictLens(kind, t, pos, min, max) {
      if (kind === 'ne') {
        const a = allMatches(d.projNames, t, pos, min, max);
        const b = allMatches(d.names, t, pos, min, max);
        return a.length && b.length ? [...new Set([...a, ...b])].sort((x, y) => y - x) : a.length ? a : b;
      }
      if (kind === 'pn') return allMatches(d.pronouns, t, pos, min, max);
      const a = allMatches(d.projVp, t, pos, min, max);
      const b = allMatches(d.vp, t, pos, min, max);
      return a.length && b.length ? [...new Set([...a, ...b])].sort((x, y) => y - x) : a.length ? a : b;
    },
  };
  const sub = (s: number, e: number): string =>
    piecesToText(layout(tokenize(text.slice(s, e), d, { ...opt, useRules: false }), text.slice(s, e), 'one', false));
  const fmtCap = (cap: Capture): string => {
    const src = text.slice(cap.s, cap.e);
    switch (cap.kind) {
      case 'n': {
        if (opt.numberStyle === 'digits' || /^[0-9０-９]+$/.test(src)) {
          const v = parseChineseNumber(src);
          return v === null ? src : String(v);
        }
        return sub(cap.s, cap.e);
      }
      case 'y':
        return parseDigits(src) ?? src;
      case 'L':
        return LABELS[src] ?? src;
      case 'hv':
        return firstMeaning(d.hanviet(src)) || src;
      case 'ne':
        return firstMeaning(d.projNames.map.get(src) ?? d.names.map.get(src) ?? src);
      case 'pn':
        return firstMeaning(d.pronouns.map.get(src) ?? src);
      default:
        return firstMeaning(d.projVp.map.get(src) ?? d.vp.map.get(src) ?? src);
    }
  };

  let i = 0;
  while (i < n) {
    const ch = text[i];
    if (isSpace(ch)) {
      i++;
      continue;
    }
    const code = text.charCodeAt(i);
    const han = isHanAt(text, i);
    if (ch === '第') {
      // Tiêu đề chương: 第59章 / 第五十九章 → "chương 59".
      const m = HEADING_RE.exec(text.slice(i, i + 12));
      if (m) {
        const num = parseChineseNumber(m[1]);
        if (num !== null) {
          toks.push({ s: i, e: i + m[0].length, k: 'rule', v: [`${LABELS[m[2]]} ${num}`] });
          i += m[0].length;
          continue;
        }
      }
    }
    if (han || isAsciiWord(code) || (code >= 0xff10 && code <= 0xff19)) {
      // Names của truyện luôn thắng.
      const lp = longest(d.projNames, text, i);
      const rule = opt.useRules && d.rules.length ? bestRule(d.ruleIndex, text, i, ctx) : null;
      const lr = rule ? rule.end - i : 0;
      if (lp > 0 && lp >= lr) {
        toks.push({ s: i, e: i + lp, k: 'name', v: meanings(d.projNames.map.get(text.substr(i, lp))!) });
        i += lp;
        continue;
      }
      const lpv = longest(d.projVp, text, i);
      const ln = longest(d.names, text, i);
      const lv = longest(d.vp, text, i);
      const top = Math.max(lpv, ln, lv);
      if (rule && lr >= top && lr > lp) {
        toks.push({ s: i, e: rule.end, k: 'rule', v: [renderRule(rule, fmtCap)] });
        i = rule.end;
        continue;
      }
      if (lp > 0) {
        toks.push({ s: i, e: i + lp, k: 'name', v: meanings(d.projNames.map.get(text.substr(i, lp))!) });
        i += lp;
        continue;
      }
      if (lpv > 0 && lpv >= ln && lpv >= lv) {
        toks.push({ s: i, e: i + lpv, k: 'vp', v: meanings(d.projVp.map.get(text.substr(i, lpv))!) });
        i += lpv;
        continue;
      }
      if (ln > 0 && (ln >= lv || opt.nameFirst)) {
        toks.push({ s: i, e: i + ln, k: 'name', v: meanings(d.names.map.get(text.substr(i, ln))!) });
        i += ln;
        continue;
      }
      if (lv > 0) {
        toks.push({ s: i, e: i + lv, k: 'vp', v: meanings(d.vp.map.get(text.substr(i, lv))!) });
        i += lv;
        continue;
      }
      const lpn = longest(d.pronouns, text, i);
      if (lpn > 0) {
        toks.push({ s: i, e: i + lpn, k: 'pn', v: meanings(d.pronouns.map.get(text.substr(i, lpn))!) });
        i += lpn;
        continue;
      }
      if (han) {
        const len = charLen(text, i);
        const c = text.substr(i, len);
        const hv = d.hanviet(c);
        toks.push({ s: i, e: i + len, k: 'hv', v: hv ? meanings(hv) : [c] });
        i += len;
        continue;
      }
      // Cụm chữ Latin / số.
      let j = i + 1;
      while (j < n && (isAsciiWord(text.charCodeAt(j)) || ((text[j] === '.' || text[j] === "'" || text[j] === '-') && j + 1 < n && isAsciiWord(text.charCodeAt(j + 1))))) j++;
      toks.push({ s: i, e: j, k: 'o', v: [text.slice(i, j)] });
      i = j;
      continue;
    }
    // Dấu câu và ký tự khác.
    if (ch === '…' || ch === '⋯') {
      let j = i;
      while (j < n && (text[j] === '…' || text[j] === '⋯')) j++;
      toks.push({ s: i, e: j, k: 'p', v: ['...'] });
      i = j;
      continue;
    }
    if (ch === '—' || ch === '─' || ch === '－') {
      let j = i;
      while (j < n && (text[j] === '—' || text[j] === '─' || text[j] === '－')) j++;
      toks.push({ s: i, e: j, k: 'p', v: ['—'] });
      i = j;
      continue;
    }
    const len = charLen(text, i);
    const c = text.substr(i, len);
    toks.push({ s: i, e: i + len, k: 'p', v: [PUNCT[c] ?? c] });
    i += len;
  }
  return toks;
}

/** Phiên âm Hán Việt từng chữ; tiếng Hàn theo từng từ, tiếng Anh không có. */
export function tokenizeHanViet(text: string, d: DictSet): Tok[] {
  if (d.lang === 'en') return [];
  if (d.lang === 'ko') {
    const part = (from: number) => shift(tokenizeKoReading(text.slice(from), d, (i) => punctAt(text, i + from)), from);
    return headingToks(text, part) ?? part(0);
  }
  const toks: Tok[] = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (isSpace(ch)) {
      i++;
      continue;
    }
    const len = charLen(text, i);
    const c = text.substr(i, len);
    if (isHanAt(text, i)) {
      const hv = d.hanviet(c);
      toks.push({ s: i, e: i + len, k: 'hv', v: hv ? meanings(hv) : [c] });
      i += len;
    } else if (isAsciiWord(text.charCodeAt(i))) {
      let j = i + 1;
      while (j < n && isAsciiWord(text.charCodeAt(j))) j++;
      toks.push({ s: i, e: j, k: 'o', v: [text.slice(i, j)] });
      i = j;
    } else if (ch === '…' || ch === '⋯') {
      let j = i;
      while (j < n && (text[j] === '…' || text[j] === '⋯')) j++;
      toks.push({ s: i, e: j, k: 'p', v: ['...'] });
      i = j;
    } else {
      toks.push({ s: i, e: i + len, k: 'p', v: [PUNCT[c] ?? c] });
      i += len;
    }
  }
  return toks;
}

export interface Piece {
  /** Văn bản hiển thị. */
  x: string;
  /** Chỉ số token nguồn, -1 nếu là khoảng trắng ghép. */
  t: number;
}

/**
 * Ghép token thành câu: chèn khoảng trắng, xử lý dấu câu, viết hoa đầu câu.
 * mode 'one' = một nghĩa, 'all' = hiện mọi nghĩa dạng [a/b].
 */
export function layout(toks: Tok[], src: string, mode: 'one' | 'all' = 'one', caps = true): Piece[] {
  const out: Piece[] = [];
  let needSpace = false;
  let capNext = caps;
  /** Tín hiệu gần nhất: start | word | end (.!?) | open | hoặc chính dấu câu. */
  let sig = 'start';
  let dq = false;
  let sq = false;
  for (let ti = 0; ti < toks.length; ti++) {
    const tok = toks[ti];
    if (tok.k === 'p') {
      const sc = src.substr(tok.s, tok.e - tok.s);
      const x = tok.v[0];
      let open = OPEN_SRC.has(sc);
      let close = CLOSE_SRC.has(sc);
      if (sc === '"') {
        open = !dq;
        close = dq;
        dq = !dq;
      } else if (sc === "'") {
        open = !sq;
        close = sq;
        sq = !sq;
      }
      if (open) {
        if (needSpace) out.push({ x: ' ', t: -1 });
        out.push({ x, t: ti });
        needSpace = false;
        if ((x === '"' || x === "'") && (sig === 'start' || sig === 'end' || sig === ':' || sig === ',' || sig === '—'))
          capNext = caps;
        sig = 'open';
        continue;
      }
      if (x === '—') {
        if (needSpace) out.push({ x: ' ', t: -1 });
        out.push({ x, t: ti });
        needSpace = true;
        sig = x;
        continue;
      }
      if (x === '·' || x === '~') {
        out.push({ x, t: ti });
        needSpace = x === '~';
        continue;
      }
      out.push({ x, t: ti });
      needSpace = true;
      if (/[.!?]$/.test(x) && x !== '...') {
        capNext = caps;
        sig = 'end';
      } else if (!close) sig = x;
      continue;
    }
    let x = mode === 'all' && tok.v.length > 1 ? '[' + tok.v.join('/') + ']' : tok.v[0];
    if (!x) continue;
    if (needSpace) out.push({ x: ' ', t: -1 });
    if (capNext) {
      x = capitalize(x);
      capNext = false;
    }
    out.push({ x, t: ti });
    needSpace = true;
    sig = 'word';
  }
  return out;
}

export function piecesToText(pieces: Piece[]): string {
  let s = '';
  for (const p of pieces) s += p.x;
  return s;
}

export function translate(text: string, d: DictSet, opt: EngineOptions = DEFAULT_OPTIONS): string {
  return piecesToText(layout(tokenize(text, d, opt), text, 'one'));
}

export function hanviet(text: string, d: DictSet): string {
  return piecesToText(layout(tokenizeHanViet(text, d), text, 'one', false));
}
