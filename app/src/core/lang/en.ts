// Dịch tiếng Anh theo từ điển: đưa từ về nguyên dạng, khớp cụm dài nhất, chọn nghĩa theo
// từ loại đoán được và đảo cụm danh từ về trật tự tiếng Việt. Đây là bản nháp để đọc hiểu.
import { longest, type DictSet } from '../dict/dictset';
import type { Tok, TokKind } from '../engine/translate';
import { EN_BASE, EN_IRREGULAR } from './en-base';
import { parseEntry, type Pos, type Sense } from './entry';

const WORD = /[A-Za-z\u00c0-\u024f]+(?:['’][A-Za-z]+)*(?:-[A-Za-z\u00c0-\u024f]+(?:['’][A-Za-z]+)*)*/y;
const NUM = /\d+(?:[.,:]\d+)*(?:st|nd|rd|th|%)?/y;
const MAX_PHRASE = 6;
const VOWEL = /[aeiouy]/;

/** Các nguyên dạng có thể có của một từ, kèm loại dạng: s số nhiều/ngôi ba · p quá khứ · g -ing · r hơn · t nhất. */
export function lemmas(word: string): Array<{ w: string; f: string }> {
  const w = word.toLowerCase().replace(/’/g, "'");
  const irr = EN_IRREGULAR.get(w);
  const out: Array<{ w: string; f: string }> = irr ? [{ w: irr.lemma, f: irr.f }, { w, f: '' }] : [{ w, f: '' }];
  const add = (x: string, f: string) => {
    if (x.length > 1 && VOWEL.test(x)) out.push({ w: x, f });
  };
  const undouble = (x: string) => (/([bdfglmnprtz])\1$/.test(x) ? x.slice(0, -1) : '');
  if (w.length > 3 && /ies$/.test(w)) add(w.slice(0, -3) + 'y', 's');
  if (w.length > 3 && /(?:s|x|z|ch|sh|o)es$/.test(w)) add(w.slice(0, -2), 's');
  if (w.length > 2 && /[^s]s$/.test(w)) add(w.slice(0, -1), 's');
  for (const [suf, f] of [['ed', 'p'], ['ing', 'g'], ['er', 'r'], ['est', 't']] as const) {
    if (!w.endsWith(suf) || w.length < suf.length + 2) continue;
    const stem = w.slice(0, -suf.length);
    if (/i$/.test(stem)) add(stem.slice(0, -1) + 'y', f);
    const un = undouble(stem);
    if (un) add(un, f);
    add(stem, f);
    add(stem + 'e', f);
  }
  return out;
}

interface Found {
  key: string;
  f: string;
  senses: Sense[];
}

/** Mục từ trong từ điển, thử khoá đúng chữ, viết thường rồi viết hoa đầu. */
function raw(d: DictSet, key: string): string | undefined {
  const v = d.vp.map.get(key) ?? d.vp.map.get(key.toLowerCase());
  return v;
}

const baseSenses = (w: string): Sense[] => (EN_BASE.get(w) ?? []).map((x) => ({ ...x, hanja: '', forms: [] }));

/** Mục từ của đúng một nguyên dạng (không theo liên kết @). */
function sensesOf(d: DictSet, w: string): Sense[] {
  const v = raw(d, w);
  return [...baseSenses(w), ...(v && !v.startsWith('@') ? parseEntry(v) : [])];
}

function find(d: DictSet, word: string): Found | null {
  const low = word.toLowerCase();
  const own = sensesOf(d, low);
  const link = raw(d, low);
  const cands = lemmas(word).filter((x) => x.w !== low);
  if (link?.startsWith('@')) {
    const w = link.slice(1).toLowerCase();
    const known = cands.find((x) => x.w === w);
    cands.unshift({ w, f: known?.f ?? (/s$/.test(low) ? 's' : /ing$/.test(low) ? 'g' : /est$/.test(low) ? 't' : 'p') });
  }
  // Từ hay gặp trong bảng cơ bản: dùng luôn, trừ khi đây chỉ là một dạng biến đổi.
  if (EN_BASE.has(low) && !EN_IRREGULAR.has(low)) return { key: low, f: '', senses: own };
  for (const { w, f } of cands) {
    const s = sensesOf(d, w);
    if (!s.length) continue;
    // "saying", "wanted", "standing" có mục riêng nhưng trong truyện thường là động từ đang chia.
    if (own.length) {
      const verb = s.filter((x) => x.pos === 'v');
      if (f === 's' || !verb.length || f === 'r' || f === 't') return f === 's' || f === 'r' || f === 't' ? (EN_BASE.has(w) || link ? { key: w, f, senses: s } : { key: low, f: '', senses: own }) : { key: low, f: '', senses: own };
      return { key: w, f, senses: [...verb, ...own] };
    }
    return { key: w, f, senses: s };
  }
  return own.length ? { key: low, f: '', senses: own } : null;
}

/** Từ điển tra cứu: mọi nguyên dạng có mục từ. */
export function lookupEn(d: DictSet, q: string): Array<{ key: string; senses: Sense[] }> {
  const out: Array<{ key: string; senses: Sense[] }> = [];
  const seen = new Set<string>();
  const push = (w: string) => {
    let v = raw(d, w);
    let key = w;
    if (v?.startsWith('@')) {
      key = v.slice(1);
      v = raw(d, key);
    }
    if (v === undefined || v.startsWith('@') || seen.has(key.toLowerCase())) return;
    seen.add(key.toLowerCase());
    // "drew" có mục riêng chép y nguyên của "draw": chỉ hiện một lần.
    if (seen.has('=' + v)) return;
    seen.add('=' + v);
    out.push({ key, senses: parseEntry(v) });
  };
  const words = q.replace(/’/g, "'").split(/\s+/).filter(Boolean);
  for (let n = Math.min(words.length, MAX_PHRASE); n >= 1; n--) {
    const rest = words.slice(1, n).join(' ');
    for (const { w } of lemmas(words[0].replace(/'s$/, ''))) push(rest ? w + ' ' + rest : w);
    if (n > 1) for (const { w } of lemmas(words[n - 1])) push([...words.slice(0, n - 1), w].join(' ').toLowerCase());
  }
  return out;
}

const POSS: Record<string, string> = { my: 'của tôi', your: 'của bạn', his: 'của hắn', her: 'của nàng', its: 'của nó', our: 'của chúng tôi', their: 'của họ', whose: 'của ai' };
const DEMO: Record<string, string> = { this: 'này', that: 'đó', these: 'này', those: 'kia' };
const MODAL: Record<string, string> = { will: 'sẽ', would: 'sẽ', can: 'có thể', could: 'có thể', may: 'có thể', might: 'có thể', must: 'phải', should: 'nên', shall: 'sẽ' };
const NEG: Record<string, string> = { "don't": 'không', "doesn't": 'không', "didn't": 'không', "won't": 'sẽ không', "wouldn't": 'sẽ không', "can't": 'không thể', cannot: 'không thể', "couldn't": 'không thể', "shouldn't": 'không nên', "mustn't": 'không được', "isn't": 'không phải là', "aren't": 'không phải là', "wasn't": 'không phải là', "weren't": 'không phải là', "ain't": 'không phải là', "haven't": 'chưa', "hasn't": 'chưa', "hadn't": 'chưa', "needn't": 'không cần', "mightn't": 'có thể không' };
const BE = new Set(['am', 'is', 'are', 'was', 'were', 'be', 'been', 'being']);
const PARTICLE = new Set('up down in on out off over away back about at for to with from into by of after around through along across under against together forward apart aside behind'.split(' '));
const TITLES = new Set('king queen prince princess lord lady sir mr mrs ms miss master captain dr professor duke duchess count baron emperor empress general commander'.split(' '));

/** Loại dùng khi xếp trật tự: thêm poss (sở hữu), demo (này/đó), aux (bị lược), mod (trợ động từ), be, name. */
type Role = Pos | 'poss' | 'demo' | 'mod' | 'be' | 'name' | 'punct' | 'num';

interface Item {
  s: number;
  e: number;
  k: TokKind;
  low: string;
  role: Role;
  v: string[];
  f: string;
  found?: Found;
}

const pick = (it: Item, pos: Pos): boolean => {
  const s = it.found?.senses.filter((x) => x.pos === pos && x.vi.length) ?? [];
  if (!s.length) return false;
  it.role = pos;
  const others = it.found!.senses.filter((x) => x.pos !== pos).flatMap((x) => x.vi);
  it.v = [...new Set([...s.flatMap((x) => x.vi), ...others])].slice(0, 12);
  return true;
};
const hasPos = (it: Item | undefined, p: Pos) => !!it?.found?.senses.some((s) => s.pos === p);

/** Danh sách mục trong câu, chưa xếp trật tự. */
function scan(text: string, d: DictSet, punct: (i: number) => { len: number; v: string }): Item[] {
  // Tách từ trước để khớp cụm nhiều từ.
  const words: Array<{ s: number; e: number; t: string }> = [];
  const items: Item[] = [];
  let i = 0;
  while (i < text.length) {
    WORD.lastIndex = i;
    const m = WORD.exec(text);
    if (m) {
      words.push({ s: i, e: i + m[0].length, t: m[0] });
      i += m[0].length;
    } else i++;
  }
  const at = new Map(words.map((w, n) => [w.s, n]));
  /** Các từ liền nhau chỉ cách bằng khoảng trắng. */
  const joined = (a: number, n: number) => {
    for (let k = a; k < a + n - 1; k++) if (!words[k + 1] || !/^[ \u00a0]+$/.test(text.slice(words[k].e, words[k + 1].s))) return false;
    return true;
  };
  let sentStart = true;
  i = 0;
  while (i < text.length) {
    if (/\s/.test(text[i])) {
      i++;
      continue;
    }
    // Tên riêng và cụm người dùng đặt: thử từ cụm dài.
    const wi = at.get(i);
    if (wi !== undefined) {
      const w = words[wi];
      let hit: Item | null = null;
      for (let n = Math.min(MAX_PHRASE, words.length - wi); n >= 1 && !hit; n--) {
        if (n > 1 && !joined(wi, n)) continue;
        const last = words[wi + n - 1];
        let e = last.e;
        let span = text.slice(w.s, e).replace(/’/g, "'").replace(/[ \u00a0]+/g, ' ');
        const poss = /'s?$/.test(span) || /'s$/.test(span);
        for (const cut of poss ? [0, 2] : [0]) {
          const key = cut ? span.slice(0, -cut) : span;
          const name = d.projNames.map.get(key) ?? d.names.map.get(key);
          const own = d.projVp.map.get(key.toLowerCase());
          if (name === undefined && own === undefined) continue;
          e = last.e - cut;
          span = key;
          const v = (name ?? own)!.split('/').map((x) => x.trim());
          hit = { s: w.s, e, k: name !== undefined ? 'name' : 'vp', low: key.toLowerCase(), role: name !== undefined ? 'name' : 'n', v, f: '' };
          break;
        }
        if (hit || n === 1) continue;
        // Cụm trong từ điển: từ đầu (động từ) hoặc từ cuối (danh từ) có thể đang ở dạng biến đổi.
        const parts = words.slice(wi, wi + n).map((x) => x.t.toLowerCase().replace(/’/g, "'"));
        const fixedKey = lemmas(parts[0]).map((x) => ({ key: [x.w, ...parts.slice(1)].join(' '), f: x.f })).find((x) => EN_BASE.has(x.key));
        const fixed = fixedKey && EN_BASE.get(fixedKey.key);
        // Động từ + giới từ trong từ điển thường là nghĩa bóng ("walk out" = đình công): chỉ dùng những cụm đã chọn sẵn.
        const phrasal = n === 2 && (PARTICLE.has(parts[1]) || /^(?:be|have|do|get)$/.test(lemmas(parts[0])[0].w) || BE.has(parts[0]));
        const heads = lemmas(parts[0]).map((x) => ({ key: [x.w, ...parts.slice(1)].join(' '), f: x.f }));
        const tails = lemmas(parts[n - 1]).slice(1).map((x) => ({ key: [...parts.slice(0, -1), x.w].join(' '), f: x.f }));
        if (fixed) hit = { s: w.s, e, k: 'vp', low: parts.join(' '), role: fixed[0].pos, v: fixed[0].vi, f: fixedKey!.f };
        else if (!phrasal)
          for (const c of [...heads, ...tails]) {
            const v = d.vp.map.get(c.key);
            if (v === undefined || v.startsWith('@')) continue;
            const senses = parseEntry(v).filter((s) => s.vi.length);
            if (!senses.length) continue;
            const role: Pos = senses[0].pos === 'x' ? 'd' : senses[0].pos;
            hit = { s: w.s, e, k: 'vp', low: c.key, role, v: senses.flatMap((s) => s.vi), f: c.f };
            break;
          }
      }
      if (hit) {
        items.push(hit);
        i = hit.e;
        sentStart = false;
        continue;
      }
      i = pushWord(items, text, w, d, sentStart);
      sentStart = false;
      continue;
    }
    // 's sau tên riêng đã khớp.
    const ps = /^['’]s(?![A-Za-z])/.exec(text.slice(i, i + 3));
    if (ps && items.length && items[items.length - 1].e === i) {
      items.push({ s: i, e: i + 2, k: 'vp', low: "'s", role: 'poss', v: ['của'], f: '' });
      i += 2;
      continue;
    }
    NUM.lastIndex = i;
    const num = NUM.exec(text);
    if (num) {
      const ord = /^(\d+)(?:st|nd|rd|th)$/.exec(num[0]);
      items.push({ s: i, e: i + num[0].length, k: 'o', low: num[0], role: ord ? 'a' : 'num', v: [ord ? 'thứ ' + ord[1] : num[0]], f: '' });
      i += num[0].length;
      sentStart = false;
      continue;
    }
    const p = punct(i);
    if (/[.!?"“”:‘(\[—]/.test(text[i])) sentStart = true;
    items.push({ s: i, e: i + p.len, k: 'p', low: text[i], role: 'punct', v: [p.v], f: '' });
    i += p.len;
  }
  return items;
}

function pushWord(items: Item[], text: string, w: { s: number; e: number; t: string }, d: DictSet, sentStart: boolean): number {
  const t = w.t.replace(/’/g, "'");
  const low = t.toLowerCase();
  const add = (s: number, e: number, k: TokKind, role: Role, v: string[], f = '', found?: Found) => items.push({ s, e, k, low, role, v, f, found });
  if (low in NEG) return add(w.s, w.e, 'vp', 'mod', [NEG[low]]), w.e;
  if (low in POSS) return add(w.s, w.e, 'vp', 'poss', [POSS[low]]), w.e;
  if (low in DEMO) return add(w.s, w.e, 'vp', 'demo', [DEMO[low]], '', { key: low, f: '', senses: (EN_BASE.get(low) ?? []).map((x) => ({ ...x, hanja: '', forms: [] })) }), w.e;
  if (low in MODAL) return add(w.s, w.e, 'vp', 'mod', [MODAL[low]]), w.e;
  if (BE.has(low)) return add(w.s, w.e, 'vp', 'be', ['là']), w.e;
  // I'm, he'll, they've, she'd, Kael's
  const ap = /^(.+)'(m|re|ll|ve|d|s)$/i.exec(t);
  if (ap) {
    const cut = w.s + ap[1].length;
    pushWord(items, text, { s: w.s, e: cut, t: ap[1] }, d, sentStart);
    const pron = /^(?:i|you|he|she|it|we|they|there|that|this|who|what|where|how|here|let)$/i.test(ap[1]);
    const suf = ap[2].toLowerCase();
    const val: [Role, string] = suf === 'll' ? ['mod', 'sẽ'] : suf === 've' ? ['mod', 'đã'] : suf === 'd' ? ['mod', 'đã'] : suf === 's' && !pron ? ['poss', 'của'] : suf === 's' && /^let$/i.test(ap[1]) ? ['p', 'chúng ta'] : ['be', 'là'];
    items.push({ s: cut, e: w.e, k: 'vp', low: "'" + suf, role: val[0], v: [val[1]], f: '' });
    return w.e;
  }
  const upper = /^\p{Lu}/u.test(t);
  const prev = items[items.length - 1];
  const found = find(d, t);
  const nameLike = upper && low !== 'i' && !(t.length > 1 && t === t.toUpperCase());
  if (nameLike) {
    const after = /^\s+(\p{Lu}[\p{Ll}])/u.test(text.slice(w.e, w.e + 4));
    const common = !!found && (TITLES.has(low) || prev?.low === 'the' || prev?.low === 'a' || prev?.low === 'an');
    const known = !!found && EN_BASE.has(found.key) && !hasPos({ found } as Item, 'n');
    // Viết hoa giữa câu mà không phải tước hiệu → tên riêng. Đầu câu thì chỉ khi từ điển không có.
    const joinedName = prev?.role === 'name' && /^\p{Lu}/u.test(text.slice(prev.s, prev.e)) && /^[ \u00a0]+$/.test(text.slice(prev.e, w.s));
    const plain = !!found && EN_BASE.has(found.key) && !hasPos({ found } as Item, 'n') && !hasPos({ found } as Item, 'a');
    // Hai từ viết hoa liền nhau ("Black Rose", "Shadow Step", "Shadow King") là một tên.
    if (!found || joinedName || (after && !TITLES.has(low) && !plain) || (!sentStart && !common && !known)) return add(w.s, w.e, 'o', 'name', [t]), w.e;
  }
  if (!found) {
    // Từ ghép bằng gạch nối: dịch từng phần nếu nhận ra hết.
    const parts = t.split('-');
    if (parts.length > 1) {
      const got = parts.map((p) => find(d, p)?.senses.find((s) => s.vi.length)?.vi[0]);
      if (got.every(Boolean)) return add(w.s, w.e, 'vp', 'a', [got.reverse().join(' ')]), w.e;
    }
    return add(w.s, w.e, 'o', upper ? 'name' : 'x', [t]), w.e;
  }
  const first = found.senses.find((s) => s.vi.length) ?? found.senses[0];
  add(w.s, w.e, 'vp', first?.pos ?? 'x', first?.vi.length ? [...new Set(found.senses.flatMap((s) => s.vi))].slice(0, 12) : [''], found.f, found);
  return w.e;
}

/** Phía sau là một mệnh đề (có động từ trước dấu câu) chứ không chỉ một danh từ. */
function clauseAhead(items: Item[], from: number): boolean {
  if (items[from]?.role === 'p') return true;
  for (let i = from + 1; i < items.length && items[i].role !== 'punct'; i++) {
    if (items[i].role === 'be' || items[i].role === 'mod') return true;
    if (hasPos(items[i], 'v') && (items[i].f || !hasPos(items[i], 'n')) && !hasPos(items[i], 'a') && items[i].f !== 'g') return true;
  }
  return false;
}

const NOUNISH = new Set<Role>(['n', 'name']);

/** Chọn từ loại theo từ đứng trước và đứng sau. */
function tag(items: Item[]) {
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const prev = items[i - 1];
    const next = items[i + 1];
    if (it.role === 'demo') {
      const nounNext = next && (hasPos(next, 'n') || hasPos(next, 'a') || next.role === 'name' || next.role === 'num') && !(it.low === 'that' && next.role === 'p');
      if (it.low === 'that' && (!nounNext || (prev && /^[va]$/.test(prev.role) && !hasPos(next, 'n')))) {
        it.role = next && next.role !== 'punct' && next.role !== 'be' ? 'c' : 'p';
        it.v = it.role === 'c' ? ['rằng', 'mà', 'đó'] : ['đó', 'điều đó'];
      } else if (!nounNext) {
        it.role = 'p';
        it.v = [/^th(is|ese)$/.test(it.low) ? 'đây' : 'đó'];
      }
      continue;
    }
    if (it.role === 'poss' && it.low === 'her' && (!next || next.role === 'punct' || !(hasPos(next, 'n') || hasPos(next, 'a') || next.role === 'name'))) {
      it.role = 'p';
      it.v = ['nàng', 'cô', 'bà'];
      continue;
    }
    if (!it.found) {
      if (it.role === 'v' && (it.f === 'g' || it.f === 'd') && prev?.role === 'be') {
        prev.role = 'mod';
        prev.v = [it.f === 'g' ? 'đang' : 'bị'];
      }
      continue;
    }
    if ((it.low === 'most' || it.low === 'more') && next && !hasPos(next, 'n') && (hasPos(next, 'a') || hasPos(next, 'd'))) {
      it.role = prev?.role === 'm' || prev?.role === 'poss' ? 'm' : 'd';
      it.v = [''];
      next.f = it.low === 'most' ? 't' : 'r';
      continue;
    }
    if (it.low === 'as' && next && /^(?:p|name|m|poss)$/.test(next.role)) {
      it.role = 'c';
      it.v = ['khi', 'như', 'vì'];
      continue;
    }
    // "so angry" = rất tức giận; "so he left" = vì vậy hắn rời đi.
    if (it.low === 'so' && next && /^(?:be|mod|v|n)$/.test(prev?.role ?? '') && (hasPos(next, 'a') || hasPos(next, 'd')) && !/^(?:p|name|m|poss|demo)$/.test(next.role) && !(prev!.role === 'n' && hasPos(next, 'n'))) {
      it.role = 'd';
      it.v = ['rất', 'quá', 'đến thế'];
      continue;
    }
    if (it.low === 'for' && next && (next.role === 'num' || next.role === 'u' || (next.role === 'm' && /^(?:moment|while|second|minute|hour|day|week|month|year|time|night)/.test(items[i + 2]?.low ?? '')))) {
      it.role = 'g';
      it.v = ['trong', 'cho'];
      continue;
    }
    if (/^(?:before|after|until|since)$/.test(it.low) && (clauseAhead(items, i + 1) || /^sun /.test(items[i + 2]?.low ?? ''))) {
      it.role = 'c';
      it.v = [{ before: 'trước khi', after: 'sau khi', until: 'cho đến khi', since: 'từ khi' }[it.low]!];
      continue;
    }
    if (it.found.key === 'get' && next && (next.f === 'r' || !hasPos(next, 'n')) && hasPos(next, 'a')) {
      pick(it, 'v');
      it.v = ['trở nên'];
      if (it.f === 'g' && prev?.role === 'be') {
        prev.role = 'mod';
        prev.v = ['đang'];
      }
      continue;
    }
    if (it.low === 'no' && next && next.role !== 'punct') {
      it.role = 'm';
      it.v = ['không có', 'không'];
      continue;
    }
    if (it.low === 'to') {
      const verb = next && hasPos(next, 'v') && !next.f && !/^(?:the|a|an)$/.test(next.low);
      if (verb) {
        it.role = 'mod';
        it.v = ['để', ''];
        // "want to go", "began to run": bỏ hẳn.
        if (prev && prev.role === 'v') it.v = [''];
      }
      continue;
    }
    if ((it.low === 'have' || it.low === 'has' || it.low === 'had') && next && (next.f === 'p' || next.f === 'd' || next.low === 'been' || (/^(?:never|not|already|just|always|ever|once|also|only|finally)$/.test(next.low) && /^[pd]$/.test(items[i + 2]?.f ?? '')))) {
      it.role = 'mod';
      it.v = ['đã'];
      continue;
    }
    if (/^(?:do|does|did)$/.test(it.low) && next && (next.low === 'not' || next.role === 'p' || next.role === 'name')) {
      it.role = 'mod';
      it.v = [''];
      continue;
    }
    const p = prev?.role;
    // -ed/-ing đứng trước danh từ sau mạo từ: "the burning tower".
    const afterDet = p === 'm' || p === 'poss' || p === 'demo' || (p === 'a' && !/ of$/.test(prev!.low)) || p === 'num' || p === 'u';
    const nextNoun = !!next && next.role !== 'punct' && (hasPos(next, 'n') || next.role === 'name') && next.f !== 'p' && next.f !== 'g';
    const fixed = EN_BASE.get(it.found.key)?.[0]?.pos;
    if (fixed && /^[pgciud]$/.test(fixed) && !(afterDet && hasPos(it, 'n')) && !it.f) {
      if (fixed === 'g' && it.low === 'like' && (p === 'p' || p === 'mod' || (prev && prev.low === 'to'))) pick(it, 'v');
      else pick(it, fixed);
      continue;
    }
    if (fixed === 'm') {
      it.role = 'm';
      const own = EN_BASE.get(it.found.key)![0].vi;
      it.v = own;
      continue;
    }
    if (afterDet) {
      if (nextNoun && (hasPos(it, 'a') ? pick(it, 'a') : (it.f === 'p' || it.f === 'g' || it.f === 'd') && pick(it, 'v') && ((it.role = 'a'), true))) continue;
      if (pick(it, 'n') || pick(it, 'a')) continue;
    }
    if (it.f === 'p' || it.f === 'd' || it.f === 'g') {
      // "without warning", "in silence": danh từ khi đứng cuối cụm giới từ.
      if (it.f === 'g' && p === 'g' && (!next || next.role === 'punct') && EN_BASE.get(it.low)?.[0].pos === 'n' && pick(it, 'n')) continue;
      if (it.f === 'g' && prev && !prev.found && prev.role === 'a' && / of$/.test(prev.low) && pick(it, 'v')) continue;
      if (pick(it, 'v')) {
        if (p === 'be') {
          prev!.v = [it.f === 'g' ? 'đang' : 'bị', it.f === 'g' ? '' : 'được'];
          prev!.role = 'mod';
        }
        continue;
      }
    }
    if ((it.f === 'r' || it.f === 't') && (pick(it, 'a') || pick(it, 'd'))) continue;
    if (p === 'mod' || p === 'p' || p === 'name' || (p === 'n' && it.f === 's') || prev?.low === 'let') {
      if (!(p === 'name' && nextNoun && !it.f && hasPos(it, 'n') && !hasPos(it, 'v')) && pick(it, 'v')) continue;
    }
    if (p === 'be' || (p === 'd' && items[i - 2]?.role === 'be')) {
      if (pick(it, 'a')) {
        const be = p === 'be' ? prev! : items[i - 2];
        be.v = ['', 'thì'];
        continue;
      }
    }
    if (nextNoun && hasPos(it, 'a') && it.f !== 's' && pick(it, 'a')) continue;
    if (p === 'g' && pick(it, 'n')) continue;
    if (p === 'n' && !it.f && hasPos(it, 'v') && !hasPos(it, 'n') && pick(it, 'v')) continue;
    if (!prev || prev.role === 'punct') {
      // Mệnh lệnh đầu câu: "Run!" ; còn lại ưu tiên theo thứ tự trong từ điển.
      if (fixed && pick(it, fixed)) continue;
    }
    if (fixed && pick(it, fixed)) continue;
    pick(it, it.found.senses.find((s) => s.vi.length)?.pos ?? 'x');
  }
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if ((it.role === 'a' || it.role === 'd') && (it.f === 'r' || it.f === 't')) it.v = it.v.map((x) => (it.f === 'r' ? x + ' hơn' : x + ' nhất'));
    // be + not → "không"; be + trạng từ/tính từ đã xử lý ở trên.
    if (items[i].role === 'be' && items[i + 1]?.low === 'not') {
      const adj = items[i + 2]?.role === 'a';
      items[i].v = [''];
      items[i + 1].v = [adj ? 'không' : 'không phải là'];
    }
    // Cụm tính từ có sẵn ("tired of", "proud of") cũng bỏ "là".
    if (it.role === 'be' && items[i + 1]?.role === 'a' && !items[i + 1].found) it.v = ['', 'thì'];
    // "had been waiting" → "đã chờ".
    if (it.low === 'been' && it.v[0] === 'đang' && items[i - 1]?.v[0] === 'đã') it.v = [''];
    // "afraid of him" → "sợ hắn"; "said to the king" → "nói với vua".
    if (it.low === 'of' && items[i - 1]?.role === 'a') it.v = [''];
    if (it.low === 'to' && it.role === 'g' && /^(?:said|say|says|saying|spoke|speak|speaks|speaking|talk|talks|talked|talking|whispered|whisper|muttered|murmured|lied|lie|apologized|according)$/.test(items[i - 1]?.low ?? '')) it.v = items[i - 1].low === 'according' ? [''] : ['với'];
    // "was in/at/on …" → "ở".
    if (items[i].role === 'be' && items[i + 1]?.role === 'g') items[i].v = [''];
  }
}

/** Đảo cụm danh từ: "her old black sword" → "kiếm đen cũ của nàng"; "Kael's sword" → "kiếm của Kael". */
function reorder(items: Item[]): Item[] {
  const out: Item[] = [];
  let i = 0;
  const isMod = (it?: Item) => !!it && (it.role === 'a' || NOUNISH.has(it.role));
  while (i < items.length) {
    const start = i;
    const lead: Item[] = [];
    let tail: Item | null = null;
    // Sở hữu cách: [cụm] 's [cụm]
    while (i < items.length && (items[i].role === 'm' || items[i].role === 'num' || items[i].role === 'u' || items[i].role === 'demo' || (items[i].role === 'poss' && items[i].low !== "'s"))) {
      const it = items[i];
      if (it.role === 'demo' || it.role === 'poss') {
        if (tail) break;
        tail = it;
      } else lead.push(it);
      i++;
    }
    const run: Item[] = [];
    while (isMod(items[i]) || (run.length > 0 && items[i]?.low === ',' && items[i - 1].role === 'a' && items[i + 1]?.role === 'a' && isMod(items[i + 2]))) {
      run.push(items[i]);
      i++;
    }
    // Phần cuối không phải danh từ thì trả lại (vị ngữ tính từ).
    let cut = run.length;
    while (cut > 0 && !NOUNISH.has(run[cut - 1].role)) cut--;
    if (!cut) {
      i = start;
      out.push(items[i]);
      i++;
      continue;
    }
    i -= run.length - cut;
    run.length = cut;
    const np = nounPhrase(lead, run, tail);
    // Chuỗi sở hữu: "the king's old sword".
    if (items[i]?.low === "'s" && items[i].role === 'poss') {
      const mark = items[i];
      const rest: Item[] = [];
      let j = i + 1;
      while (isMod(items[j]) || items[j]?.role === 'num' || items[j]?.role === 'u') rest.push(items[j++]);
      let c2 = rest.length;
      while (c2 > 0 && !NOUNISH.has(rest[c2 - 1].role)) c2--;
      if (c2) {
        const leadNum = rest.slice(0, c2).filter((x) => x.role === 'num' || x.role === 'u');
        out.push(...nounPhrase(leadNum, rest.slice(0, c2).filter((x) => !leadNum.includes(x)), null), mark, ...np);
        i += 1 + c2;
        continue;
      }
      out.push(...np, mark);
      i++;
      continue;
    }
    out.push(...np);
  }
  return out;
}

function nounPhrase(lead: Item[], run: Item[], tail: Item | null): Item[] {
  // Tước hiệu + tên, hoặc tên nhiều từ: giữ thứ tự ("Lord Kael", "Emma Watson").
  const groups: Item[][] = [];
  for (const it of run) {
    if (it.role === 'punct') continue;
    const g = groups[groups.length - 1];
    const last = g?.[g.length - 1];
    if (last && it.role === 'name' && (last.role === 'name' || (last.role === 'n' && TITLES.has(last.low)))) g.push(it);
    else groups.push([it]);
  }
  if (tail && /^th[eo]se$/.test(tail.low)) {
    const head = groups[groups.length - 1];
    if (head.length === 1) groups[groups.length - 1] = [{ ...head[0], v: head[0].v.map((x) => 'những ' + x) }];
  }
  return [...lead, ...groups.reverse().flat(), ...(tail ? [tail] : [])];
}

/**
 * Tên chương viết hoa mọi chữ đầu: hạ chữ thường những từ có trong từ điển để không nhầm là tên riêng.
 * Độ dài không đổi nên vị trí trong bản gốc vẫn đúng.
 */
export function lowerTitle(text: string, d: DictSet): string {
  const words = text.match(/[A-Za-z][A-Za-z'’]*/g) ?? [];
  if (words.filter((w) => /^[A-Z]/.test(w)).length < words.length * 0.5) return text;
  let own = 0; // cuối tên riêng của truyện đang khớp
  return text.replace(/[A-Za-z][A-Za-z'’]*/g, (w, at: number) => {
    const low = w.toLowerCase();
    own = Math.max(own, at + longest(d.projNames, text, at));
    return at < own || low === w || low === 'i' || !find(d, low) ? w : low;
  });
}

export function tokenizeEn(text: string, d: DictSet, punct: (i: number) => { len: number; v: string }): Tok[] {
  const items = scan(text, d, punct);
  tag(items);
  return invert(reorder(items)).map(({ s, e, k, v }) => ({ s, e, k, v: v.length ? v : [''] }));
}

/** "Who are you?" → "Bạn là ai?"; "What are you doing here?" → "Bạn đang làm gì ở đây?" */
function questions(items: Item[]): Item[] {
  const out = items.slice();
  for (let i = 0; i < out.length; i++) {
    const wh = out[i];
    if (!/^(?:who|what|where)$/.test(wh.low) || (i > 0 && out[i - 1].role !== 'punct' && !/^(?:and|but|so|then)$/.test(out[i - 1].low))) continue;
    const aux = out[i + 1];
    if (!aux || (aux.role !== 'be' && aux.role !== 'mod')) {
      wh.v = [wh.low === 'who' ? 'ai' : wh.low === 'what' ? 'cái gì' : 'ở đâu'];
      continue;
    }
    let j = i + 2;
    while (j < out.length && /^(?:p|name|n|poss|m|a|demo)$/.test(out[j].role)) j++;
    if (j === i + 2) {
      wh.v = [wh.low === 'who' ? 'ai' : wh.low === 'what' ? 'cái gì' : 'ở đâu'];
      continue;
    }
    const subj = out.slice(i + 2, j);
    const verb = out[j]?.role === 'v' ? out[j] : null;
    const q: Item = { ...wh, v: [wh.low === 'who' ? 'ai' : wh.low === 'what' ? 'gì' : 'ở đâu'] };
    const be: Item = verb && aux.role === 'be' ? { ...aux, v: [verb.f === 'g' ? 'đang' : 'bị'] } : wh.low === 'where' && aux.role === 'be' ? { ...aux, v: [''] } : aux;
    if (verb || !out[j] || out[j].role === 'punct') out.splice(i, (verb ? j + 1 : j) - i, ...subj, be, ...(verb ? [verb] : []), q);
  }
  return out;
}

/** "…" shouted the captain. → đội trưởng hét lên. */
function invert(items: Item[]): Item[] {
  const out = questions(items);
  for (let i = 1; i < out.length; i++) {
    if (out[i].role !== 'v' || !/["”’']/.test(out[i - 1].low) || out[i - 1].role !== 'punct') continue;
    let j = i + 1;
    while (j < out.length && /^(?:n|name|a|m|poss|p)$/.test(out[j].role) && out[j].low !== ',') j++;
    if (j > i + 1 && (j === out.length || out[j].role === 'punct' || out[j].role === 'd' || out[j].role === 'v' || out[j].role === 'c')) {
      const [v] = out.splice(i, 1);
      out.splice(j - 1, 0, v);
      i = j - 1;
    }
  }
  return out;
}

/** Gợi ý tên riêng: từ viết hoa giữa câu, lặp lại nhiều. */
export function nameCandidatesEn(paras: string[], known: (s: string) => boolean, minCount = 4): Array<{ zh: string; count: number }> {
  const counts = new Map<string, number>();
  const re = /(?<=[a-z,;]\s+)(\p{Lu}\p{Ll}+(?:[ -]\p{Lu}\p{Ll}+){0,2})/gu;
  for (const p of paras) for (const m of p.matchAll(re)) counts.set(m[1], (counts.get(m[1]) ?? 0) + 1);
  const skip = new Set('Mr Mrs Ms Miss Sir Lord Lady King Queen God Monday Tuesday Wednesday Thursday Friday Saturday Sunday January February March April May June July August September October November December English Chapter'.split(' '));
  return [...counts]
    .filter(([w, c]) => c >= minCount && !skip.has(w) && !known(w))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 80)
    .map(([zh, count]) => ({ zh, count }));
}
