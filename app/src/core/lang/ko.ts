// Dịch tiếng Hàn theo từ điển: tách trợ từ, đưa động từ về nguyên dạng, ghép nghĩa rồi chuyển
// trật tự chủ–tân–động sang chủ–động–tân. Đây là bản nháp để đọc hiểu, không phải bản dịch.
import { firstMeaning, longest, type DictSet } from '../dict/dictset';
import type { Tok, TokKind } from '../engine/translate';
import { hasHangul } from './lang';
import { parseEntry, type Pos, type Sense } from './entry';
import { KO_BASE, KO_ENDINGS, KO_IRREGULAR, KO_PARTICLES, KO_SHORT, type Case, type EndType } from './ko-base';

const nfd = (s: string) => s.normalize('NFD');
const isSyl = (ch: string | undefined) => !!ch && ch >= '가' && ch <= '힣';

// ----- Phiên âm (Revised Romanization, giản lược) -----
const LEAD = 'g kk n d tt r m b pp s ss  j jj ch k t p h'.split(' ');
const VOWEL = 'a ae ya yae eo e yeo ye o wa wae oe yo u wo we wi yu eu ui i'.split(' ');
const TAIL = ' k k k n n n t l k m l l l p l m p p t t ng t t k t p t'.split(' ');
const SURNAMES = new Set('김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차주우구민진지엄채원천방공현함변염여추도소석선설마길연위표명기반왕금옥육인맹제모탁국'.split(''));

/** Cách viết quen dùng của các họ phổ biến. */
const FAMILY: Record<string, string> = { 김: 'Kim', 강: 'Kang', 오: 'Oh', 노: 'Noh', 심: 'Shim', 구: 'Koo', 성: 'Sung', 주: 'Joo', 이: 'Lee', 박: 'Park', 최: 'Choi', 정: 'Jung', 조: 'Cho', 윤: 'Yoon', 임: 'Lim', 신: 'Shin', 유: 'Yoo', 문: 'Moon', 우: 'Woo', 안: 'Ahn', 권: 'Kwon' };

export function romanize(word: string, name = false): string {
  const syl = [...word].map((ch) => {
    if (!isSyl(ch)) return ch;
    const n = ch.charCodeAt(0) - 0xac00;
    return LEAD[Math.floor(n / 588)] + VOWEL[Math.floor((n % 588) / 28)] + TAIL[n % 28];
  });
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (!name) return syl.join('');
  if (syl.length === 3 && FAMILY[word[0]]) return FAMILY[word[0]] + ' ' + cap(syl.slice(1).join(''));
  return syl.length === 3 && SURNAMES.has(word[0]) ? cap(syl[0]) + ' ' + cap(syl.slice(1).join('')) : cap(syl.join(''));
}

// ----- Bảng gốc từ và vĩ tố -----
interface StemHit {
  head: string;
  inf: boolean;
}
const cache = new WeakMap<Map<string, string>, Map<string, StemHit[]>>();

/** Gốc động/tính từ (dạng jamo) → nguyên dạng, dựng từ các dạng chia có sẵn trong từ điển. */
function stemsOf(d: DictSet): Map<string, StemHit[]> {
  const hit = cache.get(d.vp.map);
  if (hit) return hit;
  const stems = new Map<string, StemHit[]>();
  const add = (stem: string, head: string, inf: boolean) => {
    if (!stem) return;
    const list = stems.get(stem) ?? stems.set(stem, []).get(stem)!;
    const cur = list.find((x) => x.head === head);
    if (!cur) list.push({ head, inf });
    else cur.inf ||= inf;
  };
  const verb = (key: string, forms: string[]) => {
    const base = key.slice(0, -1);
    add(nfd(base), key, false);
    if (key.endsWith('하다')) {
      add(nfd(key.slice(0, -2) + '해'), key, true);
      add(nfd(key.slice(0, -2) + '하여'), key, true);
    }
    // Động từ gốc nguyên âm: dạng 아/어 rút gọn (가, 서, 봐, 마셔, 배워…).
    const j = nfd(base);
    const last = j[j.length - 1];
    const con = CONTRACT[last];
    if (con) add(j.slice(0, -1) + con, key, true);
    if (last === '\u1161' || last === '\u1165' || last === '\u1162' || last === '\u1166' || last === '\u1167') add(j, key, true);
    // Gốc ㄹ rụng trước ㄴ, ㅂ, ㅅ: 만들다 → 만드는.
    if (last === '\u11af') add(j.slice(0, -1), key, false);
    for (const f of forms) {
      const x = nfd(f);
      if (/(?:니다|고|지)$/.test(f)) continue;
      if (f.endsWith('니')) add(x.slice(0, -2), key, false);
      else if (/[는은]$/.test(f)) continue;
      else if (x.endsWith('\u11ab')) add(x.slice(0, -1), key, false);
      else add(x, key, true);
    }
  };
  for (const [key, v] of d.vp.map) {
    if (key.length < 2 || !key.endsWith('다') || !/\{[vab]/.test(v)) continue;
    verb(key, parseEntry(v).flatMap((s) => s.forms));
  }
  for (const [key, list] of KO_BASE) if (key.endsWith('다') && key.length > 1 && list.some((x) => x.pos === 'v' || x.pos === 'a')) verb(key, []);
  for (const [f, key] of Object.entries(KO_IRREGULAR)) stems.set(nfd(f), [{ head: key, inf: true }, ...(stems.get(nfd(f)) ?? []).filter((x) => x.head !== key)]);
  cache.set(d.vp.map, stems);
  return stems;
}
/** ㅗ→ㅘ, ㅜ→ㅝ, ㅣ→ㅕ, ㅡ→ㅓ, ㅚ→ㅙ */
const CONTRACT: Record<string, string> = { '\u1169': '\u116a', '\u116e': '\u116f', '\u1175': '\u1167', '\u1173': '\u1165', '\u116c': '\u116b' };

interface Ending {
  t: EndType;
  pre: string;
  post: string;
}
const ENDINGS = new Map<string, Ending>();
for (const [t, forms, pre = '', post = ''] of KO_ENDINGS) for (const f of forms.split(' ')) if (!ENDINGS.has(nfd(f))) ENDINGS.set(nfd(f), { t, pre, post });
const TENSE = new RegExp(`^(${['으시', '시', '으셔', '셔', '으세', '세'].map(nfd).join('|')})?(${['았었', '었었', '았', '었', '였', '\u11bb었', '\u11bb'].map(nfd).join('|')})?(${nfd('겠')})?`);

interface Inflect extends Ending {
  past: boolean;
  fut: boolean;
  /** Vĩ tố là ㄹ/을 (tương lai, khả năng). */
  l: boolean;
  /** Vĩ tố 고 (고 있다, 고 싶다). */
  go: boolean;
}

function readEnding(rest: string, inf: boolean): Inflect | null {
  const mk = (e: Ending, past: boolean, fut: boolean, r: string): Inflect => ({ ...e, past, fut, l: r === '\u11af' || r === nfd('을'), go: r === nfd('고') });
  if (!rest) return inf ? mk({ t: 'i', pre: '', post: '' }, false, false, '') : null;
  const direct = ENDINGS.get(rest);
  if (direct) return mk(direct, false, false, rest);
  const m = TENSE.exec(rest)!;
  if (!m[0]) return null;
  if (m[2]?.startsWith('\u11bb') && !inf && !m[1]) return null;
  const tail = rest.slice(m[0].length);
  const past = !!m[2];
  const fut = !!m[3];
  if (!tail) return null;
  const e = ENDINGS.get(tail);
  return e ? mk(e, past, fut, tail) : null;
}

// ----- Phân tích một cụm viết liền (어절) -----
interface Word {
  /** n danh từ/đại từ · v động/tính từ · m định từ · d trạng từ · c liên từ · i thán từ · name chưa có trong từ điển */
  kind: 'n' | 'v' | 'm' | 'd' | 'c' | 'i' | 'name';
  head: string;
  vi: string[];
  hanja: string;
  case: Case;
  pre: string;
  post: string;
  inf?: Inflect;
  adj?: boolean;
  /** Danh từ + 이다. */
  cop?: boolean;
  /** Phần trợ từ/vĩ tố đã tách. */
  tail: string;
}

function sensesOf(d: DictSet, w: string): Sense[] {
  const v = d.vp.map.get(w);
  const base = KO_BASE.get(w);
  return [...(base ?? []).map((x) => ({ ...x, hanja: '', forms: [] })), ...(v ? parseEntry(v) : [])];
}
const NOUN_POS = new Set<Pos>(['n', 'p', 'u', 'x']);
const VERB_POS = new Set<Pos>(['v', 'a', 'b']);
const viOf = (s: Sense[]) => [...new Set(s.flatMap((x) => x.vi))].slice(0, 10);

function nounWord(d: DictSet, stem: string): Pick<Word, 'vi' | 'hanja' | 'head'> | null {
  const s = sensesOf(d, stem).filter((x) => NOUN_POS.has(x.pos) && x.vi.length);
  return s.length ? { head: stem, vi: viOf(s), hanja: s.find((x) => x.hanja)?.hanja ?? '' } : null;
}

const NO_CASE = { case: 'none' as Case, pre: '', post: '' };

/** Tách phần sau danh từ: số nhiều 들, trợ từ, hoặc 이다 đã chia. */
function nounTail(rest: string): (Pick<Word, 'case' | 'pre' | 'post' | 'inf' | 'cop'> & { plural: boolean }) | null {
  let r = rest;
  const plural = r.startsWith('들');
  if (plural) r = r.slice(1);
  if (!r) return { ...NO_CASE, plural };
  const p = KO_PARTICLES[r];
  if (p) return { case: p[0], pre: p[1], post: p[2] ?? '', plural };
  // 이다: 기사이다, 기사다, 기사였다, 왕인, 적입니다…
  const j = nfd(r);
  const yi = nfd('이');
  const cut = j.startsWith(yi) ? j.slice(2) : /^(?:다|였|라고|라는|라면|지만|죠|군|냐|며|고|니까|든|인)/.test(r) ? j : null;
  if (cut) {
    const inf = cut === nfd('에요') || cut === nfd('야') ? { t: 'f' as const, pre: '', post: '', past: false, fut: false, l: false, go: false } : readEnding(cut, true);
    if (inf && inf.t !== 'i' && inf.t !== 'a') return { ...NO_CASE, inf, cop: true, plural };
  }
  if (r === '예요') return { ...NO_CASE, inf: { t: 'f', pre: '', post: '', past: false, fut: false, l: false, go: false }, cop: true, plural };
  return null;
}

function asNoun(d: DictSet, w: string, min: number): Word | null {
  for (let len = w.length; len >= min; len--) {
    const stem = w.slice(0, len);
    const tail = nounTail(w.slice(len));
    if (!tail) continue;
    const n = nounWord(d, stem);
    if (!n) continue;
    const { plural, ...t } = tail;
    return { kind: 'n', ...n, vi: plural ? n.vi.map((x) => 'những ' + x) : n.vi, ...t, tail: w.slice(len) };
  }
  return null;
}

/** Danh từ ghép viết liền: 마법검을 → kiếm + ma pháp. */
function asCompound(d: DictSet, w: string): Word | null {
  for (let len = w.length; len >= 3; len--) {
    const tail = nounTail(w.slice(len));
    if (!tail) continue;
    for (let a = len - 1; a >= 2; a--) {
      const x = nounWord(d, w.slice(0, a));
      const y = x && nounWord(d, w.slice(a, len));
      if (!x || !y) continue;
      const { plural, ...t } = tail;
      return { kind: 'n', head: w.slice(0, len), vi: [`${plural ? 'những ' : ''}${y.vi[0]} ${x.vi[0]}`], hanja: x.hanja && y.hanja ? x.hanja + y.hanja : '', ...t, tail: w.slice(len) };
    }
  }
  return null;
}

function asVerb(d: DictSet, w: string): Word | null {
  const stems = stemsOf(d);
  const j = nfd(w);
  for (let k = j.length; k >= 2; k--) {
    const hits = stems.get(j.slice(0, k));
    if (!hits) continue;
    let best: { h: StemHit; inf: Inflect } | null = null;
    for (const h of hits) {
      const inf = readEnding(j.slice(k), h.inf);
      if (inf && (!best || (KO_BASE.has(h.head) && !KO_BASE.has(best.h.head)))) best = { h, inf };
    }
    if (!best) continue;
    const all = sensesOf(d, best.h.head);
    const s = all.filter((x) => VERB_POS.has(x.pos) && x.vi.length);
    if (!s.length) continue;
    return { kind: 'v', head: best.h.head, vi: viOf(s), hanja: s.find((x) => x.hanja)?.hanja ?? '', ...NO_CASE, inf: best.inf, adj: s[0].pos === 'a', tail: '' };
  }
  // Danh từ + 하다/되다 chưa có mục riêng.
  for (let len = w.length - 1; len >= 2; len--) {
    const n = nounWord(d, w.slice(0, len));
    if (!n) continue;
    const rest = w.slice(len);
    const jr = nfd(rest);
    for (const [st, inf] of [['하', false], ['해', true], ['하여', true], ['되', false], ['돼', true], ['되어', true]] as const) {
      const e = jr.startsWith(nfd(st)) ? readEnding(jr.slice(nfd(st).length), inf) : null;
      if (e) return { kind: 'v', head: n.head + (/^[되돼]/.test(st) ? '되다' : '하다'), vi: n.vi.map((x) => (/^[되돼]/.test(st) ? 'được ' : '') + x), hanja: n.hanja, ...NO_CASE, inf: e, tail: '' };
    }
  }
  return null;
}

function analyze(d: DictSet, w: string): Word {
  const short = KO_SHORT[w];
  if (short) {
    const p = KO_PARTICLES[short[1]];
    const n = nounWord(d, short[0]);
    if (n && p) return { kind: 'n', ...n, case: p[0], pre: p[1], post: p[2] ?? '', tail: short[1] };
  }
  // 이/그/저 đứng một mình là định từ ("그 말" = lời đó); đại từ thì luôn kèm trợ từ.
  if (/^[이그저]$/.test(w)) return { kind: 'm', head: w, vi: KO_BASE.get(w)!.find((x) => x.pos === 'm')!.vi, hanja: '', ...NO_CASE, tail: '' };
  // Danh từ hay gặp + trợ từ một chữ, khi cả cụm lại trùng với một từ hiếm (성은: tòa thành + 은, không phải 聖恩).
  const cutStem = w.slice(0, -1);
  if (/[은는이가을를의에도만]$/.test(w) && !KO_BASE.has(w) && KO_BASE.get(cutStem)?.some((x) => NOUN_POS.has(x.pos)) && d.vp.map.has(w)) {
    const p = KO_PARTICLES[w.slice(-1)];
    return { kind: 'n', ...nounWord(d, cutStem)!, case: p[0], pre: p[1], post: p[2] ?? '', tail: w.slice(-1) };
  }
  const whole = sensesOf(d, w);
  const base = KO_BASE.get(w);
  const plain = whole.find((s) => s.vi.length && /^[mdci]$/.test(s.pos));
  if (plain && (base ? base[0].pos === plain.pos || !NOUN_POS.has(base[0].pos) : !whole.some((s) => s.pos === 'n')))
    return { kind: plain.pos as Word['kind'], head: w, vi: viOf(whole.filter((s) => s.pos === plain.pos)), hanja: plain.hanja, ...NO_CASE, tail: '' };
  const n2 = asNoun(d, w, 2);
  const n1 = n2 ?? asNoun(d, w, 1);
  const v = asVerb(d, w);
  const particle = (n: Word) => /^(?:을|를|에|에게|의|에서|으로|로|과|와|도|만|까지|부터|들.*)$/.test(n.tail);
  if (n1 && v && KO_BASE.has(v.head) && !particle(n1) && (!KO_BASE.has(n1.head) || (n1.cop && /^(?:다|고|며|니까|든|지만|자)$/.test(n1.tail)))) return v;
  // Danh từ một âm tiết + 는 hay trùng với động từ đang chia (가는, 하는): nghiêng về động từ.
  if (n1 && v && !n2) {
    const strong = KO_BASE.has(n1.head) && !(KO_BASE.has(v.head) && v.inf?.t === 'm');
    if (strong || particle(n1) || n1.tail === '은') return n1;
    return v;
  }
  if (n2 && v) return v.head.length - 1 > n2.head.length || (n2.cop && !v.adj) || (!n2.tail && v.inf?.t === 'f') ? v : n2;
  // 이민호가: họ + tên hai chữ + trợ từ, dù cũng ghép được từ hai danh từ (이민 + 호가).
  if (!n1 && !v && w.length === 4 && SURNAMES.has(w[0]) && /[은는이가을를의도]$/.test(w)) {
    const { plural: _, ...t } = nounTail(w.slice(3))!;
    return { kind: 'name', head: w.slice(0, 3), vi: [romanize(w.slice(0, 3), true)], hanja: '', ...t, tail: w.slice(3) };
  }
  const got = n1 ?? v ?? asCompound(d, w);
  if (got) return got;
  // Không có trong từ điển: thường là tên riêng, tách trợ từ dài nhất.
  for (let len = Math.min(2, w.length); len <= w.length; len++) {
    const tail = nounTail(w.slice(len));
    if (!tail) continue;
    const { plural, ...t } = tail;
    const stem = w.slice(0, len) + (plural ? '들' : '');
    return { kind: 'name', head: stem, vi: [romanize(stem, true)], hanja: '', ...t, tail: w.slice(len) };
  }
  return { kind: 'name', head: w, vi: [romanize(w, true)], hanja: '', ...NO_CASE, tail: '' };
}

// ----- Ghép câu -----
interface Item extends Word {
  /** Chữ gốc của cụm. */
  w: string;
  s: number;
  e: number;
  k: TokKind;
  aux: string[];
}
type Node = Item | { s: number; e: number; k: TokKind; kind: 'punct' | 'other'; v: string };

function scan(text: string, d: DictSet, punct: (i: number) => { len: number; v: string }): Node[] {
  const out: Node[] = [];
  let i = 0;
  while (i < text.length) {
    if (/\s/.test(text[i])) {
      i++;
      continue;
    }
    if (isSyl(text[i])) {
      let e = i;
      while (isSyl(text[e])) e++;
      const own = longest(d.projNames, text, i);
      const vp = longest(d.projVp, text, i);
      const len = Math.max(own, vp);
      if (len) {
        const key = text.substr(i, len);
        let end = i + len;
        while (isSyl(text[end])) end++;
        const tail = nounTail(text.slice(i + len, end));
        const fits = tail || !isSyl(text[i + len]);
        if (fits) {
          const { plural: _, ...t } = tail ?? { ...NO_CASE, plural: false };
          const v = own >= vp ? d.projNames.map.get(key)! : d.projVp.map.get(key)!;
          out.push({ kind: 'n', head: key, vi: v.split('/').map((x) => x.trim()), hanja: '', ...t, tail: text.slice(i + len, end), w: text.slice(i, end), s: i, e: end, k: own >= vp ? 'name' : 'vp', aux: [] });
          i = end;
          continue;
        }
      }
      // "검은 문" = cửa đen; "검은 빛났다" = thanh kiếm tỏa sáng: nhìn từ đứng ngay sau.
      const after = text.slice(i, e) === '검은' ? /^ +([가-힣]+)/.exec(text.slice(e, e + 40)) : null;
      const black = after && /^(?:n|name)$/.test(analyze(d, after[1]).kind) ? asVerb(d, '검은') : null;
      // "옷을 입은 남자": sau tân ngữ thì 입은 là động từ "mặc", không phải "miệng" + 은.
      const last = out[out.length - 1];
      const worn = /은$/.test(text.slice(i, e)) && isItem(last) && /[을를]$/.test(last.w) ? asVerb(d, text.slice(i, e)) : null;
      const w = black ?? (worn?.inf ? worn : null) ?? analyze(d, text.slice(i, e));
      // 들었다 là quá khứ của cả 듣다 (nghe) lẫn 들다 (giơ, cầm): chọn theo tân ngữ.
      if (w.head === '듣다' && isItem(last) && /^(?:손|팔|검|칼|창|활|도끼|방패|지팡이|잔|술잔|고개|머리|얼굴|무기|책|눈)$/.test(last.head) && /[을를]$/.test(last.w)) {
        w.head = '들다';
        w.vi = /^(?:고개|머리|얼굴|눈)$/.test(last.head) ? ['ngẩng'] : ['giơ', 'cầm', 'nâng'];
      }
      out.push({ ...w, w: text.slice(i, e), s: i, e, k: w.kind === 'name' ? 'hv' : 'vp', aux: [] });
      i = e;
      continue;
    }
    const m = /^[A-Za-z0-9\u00c0-\u024f]+(?:[.,'-][A-Za-z0-9]+)*%?/.exec(text.slice(i, i + 80));
    if (m) {
      // "S급", "3명을": phần Hangul dính sau số/chữ được đọc riêng ở vòng sau.
      out.push({ s: i, e: i + m[0].length, k: 'o', kind: 'other', v: m[0] });
      i += m[0].length;
      continue;
    }
    const p = punct(i);
    out.push({ s: i, e: i + p.len, k: 'p', kind: 'punct', v: p.v });
    i += p.len;
  }
  return out;
}

const isItem = (n: Node | undefined): n is Item => !!n && n.kind !== 'punct' && n.kind !== 'other';
const isVerb = (n: Node | undefined): n is Item => isItem(n) && n.kind === 'v';

/** Gộp các cụm trợ động từ: 가지 않았다, 가고 있다, 갈 수 있다, 가야 한다, 가고 싶다, 가 보다… */
function mergeAux(nodes: Node[]): Node[] {
  const out: Node[] = [];
  for (let i = 0; i < nodes.length; i++) {
    let cur = nodes[i];
    // 안/못 + động từ.
    if (isItem(cur) && cur.kind === 'd' && (cur.head === '안' || cur.head === '못') && isVerb(nodes[i + 1])) {
      const v = nodes[++i] as Item;
      cur = { ...v, s: cur.s, aux: [cur.head === '안' ? 'không' : 'không thể', ...v.aux] };
    }
    while (isVerb(cur) && cur.inf && i + 1 < nodes.length) {
      const n1: Node = nodes[i + 1];
      if (!isItem(n1)) break;
      const n2 = nodes[i + 2];
      const inf = cur.inf;
      const take = (by: Item, aux: string[], used: number): Item => ({ ...(cur as Item), e: by.e, inf: by.inf, aux: [...aux, ...(cur as Item).aux] });
      let next: Item | null = null;
      let used = 1;
      if (inf.t === 'g' && /^(?:마|말)(?:$|[라세십아시요])/.test(n1.w)) next = { ...(cur as Item), e: n1.e, inf: { ...inf, t: 'f' }, aux: ['đừng', ...(cur as Item).aux] };
      else if (inf.t === 'n' && isVerb(n1) && n1.head === '시작하다') next = take(n1, ['bắt đầu'], 1);
      else if (inf.t === 'g' && isVerb(n1) && /^(?:않다|못하다|말다|아니하다)$/.test(n1.head)) next = take(n1, [n1.head === '말다' ? 'đừng' : n1.head === '못하다' ? 'không thể' : 'không'], 1);
      else if (inf.go && isVerb(n1) && n1.head === '있다') next = take(n1, ['đang'], 1);
      else if (inf.go && isVerb(n1) && n1.head === '싶다') next = take(n1, ['muốn'], 1);
      else if (inf.t === 'a' && isVerb(n1) && /^(?:하다|되다)$/.test(n1.head)) next = take(n1, ['phải'], 1);
      else if (inf.t === 'i' && isVerb(n1) && /^(?:있다|버리다|주다|드리다|내다|놓다|두다|오다|가다|지다|대다)$/.test(n1.head)) next = take(n1, [], 1);
      else if (inf.t === 'i' && isVerb(n1) && n1.head === '보다') next = take(n1, ['thử'], 1);
      else if (inf.l && n1.head === '수' && isVerb(n2) && /^(?:있다|없다)$/.test(n2.head)) {
        next = take(n2, [n2.head === '있다' ? 'có thể' : 'không thể'], 2);
        used = 2;
      } else if (inf.t === 'm' && /^[것거]$/.test(n1.head) && n1.cop) next = { ...take(n1, [], 1), inf: { ...n1.inf!, past: inf.past || n1.inf!.past, fut: inf.l } };
      else if (inf.t === 'm' && n1.kind === 'n' && (n1.head === '때' || n1.head === '순간') && !n1.cop) next = { ...take(n1, [], 1), inf: { ...inf, t: 'c', pre: 'khi', post: '', l: false, go: false } };
      else if (inf.t === 'm' && n1.kind === 'n' && n1.head === '것') next = { ...n1, s: cur.s, vi: cur.vi.map((x) => 'việc ' + [...(cur as Item).aux, x].join(' ')) };
      if (!next) break;
      cur = next;
      i += used;
    }
    out.push(cur);
  }
  return out;
}

/** Danh từ chỉ vị trí: "문 앞에" → "trước cửa", không cần chữ "ở". */
const PLACE = new Set(['앞', '뒤', '위', '아래', '속', '안', '밖', '옆', '사이', '곁']);
/** Đi với (으)로 thì là hướng tới, không phải phương tiện. */
const FACE = /^(?:.*얼굴|표정|.*목소리|눈|눈빛|마음|말투|기세)$/;
const TOWARD = /^(?:.*쪽|전|곳|집|방|성|앞|뒤|위|아래|안|밖|여기|거기|저기|어디|세계|왕국|제국|.*문)$/;
/** Chữ nối đặt ở đầu mệnh đề thay vì sát động từ. */
const FRONT = new Set(['nếu', 'nếu muốn', 'khi', 'vì', 'dù', 'ngay khi']);

/** Chữ hiển thị của một mục, mọi nghĩa. */
function render(it: Item, nextIsNoun: boolean): string[] {
  const join = (...a: string[]) => a.filter(Boolean).join(' ');
  if (it.kind === 'v' || it.cop) {
    const f = it.inf!;
    const tense = f.fut || (f.t === 'm' && f.l) ? 'sẽ' : '';
    return it.vi.map((x) => join(FRONT.has(f.pre) ? '' : f.pre, tense, ...it.aux, it.cop ? 'là' : '', x));
  }
  if (it.case === 'and') return it.vi.map((x) => (nextIsNoun ? join(x, 'và') : join('với', x)));
  const pre = it.pre === 'ở' && PLACE.has(it.head) ? '' : it.pre === 'bằng' && TOWARD.test(it.head) ? 'về' : it.pre === 'bằng' && FACE.test(it.head) ? 'với' : it.pre;
  return it.vi.map((x) => join(pre, x, it.post));
}

const addTo = (t: Tok, pre: string, post: string): Tok => ({ ...t, v: t.v.map((x) => [pre, x, post].filter(Boolean).join(' ')) });

interface Group {
  role: 'subj' | 'obj' | 'obl' | 'gen' | 'mod' | 'demo' | 'det' | 'bare' | 'verb' | 'other' | 'adv' | 'punct' | 'and';
  toks: Tok[];
  /** Trợ từ đi kèm, để xử lý riêng 있다, 아니다, 되다. */
  tail?: string;
  head?: string;
}

function arrange(nodes: Node[]): Tok[] {
  let groups: Group[] = [];
  const out: Tok[] = [];
  const flush = () => {
    for (const g of groups) out.push(...g.toks);
    groups = [];
  };
  /** Lấy các nhóm cuối có vai cho trước. */
  const popWhile = (roles: string) => {
    const got: Group[] = [];
    while (groups.length && roles.includes('|' + groups[groups.length - 1].role + '|')) got.unshift(groups.pop()!);
    return got;
  };
  nodes.forEach((n, i) => {
    if (!isItem(n)) {
      const tok: Tok = { s: n.s, e: n.e, k: n.k, v: [n.v] };
      if (n.kind === 'punct') {
        flush();
        out.push(tok);
      } else groups.push({ role: 'det', toks: [tok] });
      return;
    }
    const next = nodes[i + 1];
    const nextNoun = isItem(next) && (next.kind === 'n' || next.kind === 'name' || next.kind === 'm');
    const tok: Tok = { s: n.s, e: n.e, k: n.k, v: render(n, nextNoun) };
    if (n.kind === 'm') return void groups.push({ role: /^(?:이|그|저|이런|그런|저런|다른|새|첫|어떤|무슨)$/.test(n.head) ? 'demo' : 'det', toks: [tok] });
    if (n.kind === 'n' || n.kind === 'name') {
      // Cụm danh từ: [số từ] danh từ [danh từ phụ] [định ngữ] [sở hữu] [này/đó]
      const parts = popWhile('|gen|mod|demo|det|bare|and|');
      const by = (r: Group['role']) => parts.filter((p) => p.role === r).flatMap((p) => p.toks);
      const ands = by('and');
      const bare = parts.filter((p) => p.role === 'bare').reverse();
      if (/^(?:전|후|뒤|급)$/.test(n.head) && parts.some((p) => p.role === 'det')) {
        // "10년 전으로" → về 10 năm trước; "S급" → cấp S.
        const num = [...by('det'), ...bare.flatMap((p) => p.toks)];
        const own = n.head === '급';
        const word = own ? tok : { ...tok, v: n.vi };
        const g = own ? [word, ...num] : [...num, word];
        const lead = tok.v[0].slice(0, -n.vi[0].length).trim();
        if (!own && lead) g[0] = addTo(g[0], lead, '');
        groups.push({ role: n.case === 'none' ? 'bare' : n.case === 'obl' ? 'obl' : n.case === 'gen' ? 'gen' : 'subj', toks: [...g, ...by('mod'), ...by('gen')], tail: n.tail, head: n.head });
        return;
      }
      const toks = [...ands, ...by('det'), tok, ...bare.flatMap((p) => p.toks), ...by('mod'), ...by('gen'), ...by('demo')];
      if (n.cop && n.inf!.t === 'm') return void groups.push({ role: 'mod', toks });
      if (n.cop) return void closeClause(toks, n);
      const role: Group['role'] = n.case === 'and' ? (nextNoun ? 'and' : 'obl') : n.case === 'gen' ? 'gen' : n.case === 'obj' ? 'obj' : n.case === 'obl' ? 'obl' : n.case === 'none' && n.kind === 'n' && nextNoun && !KO_PRON.has(n.head) ? 'bare' : 'subj';
      groups.push({ role, toks, tail: n.tail, head: n.head });
      return;
    }
    if (n.kind === 'v') {
      const t = n.inf!.t;
      if (t === 'm') {
        const rest = n.adj ? [] : popWhile('|obj|obl|');
        groups.push({ role: 'mod', toks: [tok, ...rest.filter((g) => g.role === 'obj').flatMap((g) => g.toks), ...rest.filter((g) => g.role === 'obl').flatMap((g) => g.toks)] });
        return;
      }
      if (t === 'd') return void groups.push({ role: 'adv', toks: [tok] });
      closeClause([tok], n);
      return;
    }
    groups.push({ role: 'other', toks: [tok] });
  });
  /** Gặp động từ chính: đưa tân ngữ và trạng ngữ nơi chốn ra sau động từ, đặt chữ nối đúng chỗ. */
  function closeClause(verb: Tok[], it: Item) {
    const inf = it.inf!;
    const last = groups[groups.length - 1];
    const plainAux = !it.aux.length && it.kind === 'v';
    if (last?.role === 'subj' && /^[이가]$/.test(last.tail ?? '')) {
      // "꿈이 아니다", "왕이 되다": danh từ đứng ngay trước là bổ ngữ.
      if (/^(?:아니다|되다)$/.test(it.head)) last.role = 'obj';
      // "검이 있다": có kiếm.
      else if (/^(?:있다|없다)$/.test(it.head) && plainAux) last.role = 'obj';
    } else if (it.head === '있다' && plainAux && groups.some((g) => g.role === 'obl') && groups.some((g) => g.role === 'subj')) verb = verb.map((t) => ({ ...t, v: groups.some((g) => g.role === 'obl' && g.toks[0].v[0].startsWith('ở ')) ? [''] : ['ở'] }));
    // "말도 하지 않았다": chủ ngữ thứ hai mang 도 là tân ngữ.
    if (last?.role === 'subj' && last.tail === '도' && it.kind === 'v' && !it.adj && groups.some((g) => g !== last && g.role === 'subj')) {
      last.role = 'obj';
      if (it.aux[0]?.startsWith('không')) last.toks = last.toks.map((t) => ({ ...t, v: t.v.map((x) => x.replace(/^cả /, '')) }));
    }
    if (it.head === '하다' && last?.head === '말' && last.role === 'obj') verb = verb.map((t) => ({ ...t, v: t.v.map((x) => x.replace('làm', 'nói')) }));
    const swap = MOTION.test(it.head) ? { ở: /^들어/.test(it.head) ? '' : 'đến' } : FROM.test(it.head) ? { cho: 'từ' } : it.head === '묻다' ? { cho: '' } : /말하다$/.test(it.head) ? { cho: 'với' } : null;
    if (swap)
      for (const g of groups)
        if (g.role === 'obl' && /^(?:에|에게|한테|께)$/.test(g.tail ?? ''))
          for (const [a, b] of Object.entries(swap)) g.toks = g.toks.map((t) => ({ ...t, v: t.v.map((x) => (x.startsWith(a + ' ') ? (b + x.slice(a.length)).trim() : x)) }));
    const of = (r: Group['role']) => groups.filter((g) => g.role === r).flatMap((g) => g.toks);
    const exist = /^(?:있다|없다)$/.test(it.head) && plainAux && last?.role === 'obj';
    const front = groups.filter((g) => g.role !== 'obj' && g.role !== 'adv' && (g.role !== 'obl' || exist)).flatMap((g) => g.toks);
    const all = [...front, ...verb, ...of('obj'), ...of('adv'), ...(exist ? [] : of('obl'))];
    if (FRONT.has(inf.pre)) all[0] = addTo(all[0], inf.pre, '');
    if (inf.post) all[all.length - 1] = addTo(all[all.length - 1], '', inf.post);
    out.push(...all);
    groups = [];
  }
  flush();
  return out;
}
/** Động từ di chuyển: "집에 가다" → đi đến nhà. */
const MOTION = /^(?:가다|오다|들어가다|들어오다|돌아가다|돌아오다|도착하다|향하다|다가가다|다가오다|올라가다|내려가다)$/;
const FROM = /^(?:배우다|받다|듣다|얻다|빌리다)$/;
const KO_PRON = new Set(['나', '저', '너', '그', '그녀', '우리', '당신']);

export function tokenizeKo(text: string, d: DictSet, punct: (i: number) => { len: number; v: string }): Tok[] {
  return arrange(mergeAux(scan(text, d, punct)));
}

const hanOf = (d: DictSet, h: string) => d.hanvietOf(h.replace(/[가-힣\s]/g, ''));

/** Âm Hán Việt của từ gốc Hán; từ khác thì phiên âm Latin. */
export function readingKo(d: DictSet, w: string): string {
  const a = analyze(d, w);
  if (a.hanja) return firstMeaning(hanOf(d, a.hanja));
  return a.kind === 'name' ? a.vi[0] : romanize(a.head);
}

export function tokenizeKoReading(text: string, d: DictSet, punct: (i: number) => { len: number; v: string }): Tok[] {
  return scan(text, d, punct).map((n) => {
    if (!isItem(n)) return { s: n.s, e: n.e, k: n.k, v: [n.v] };
    if (n.k === 'name') return { s: n.s, e: n.e, k: n.k, v: n.vi };
    return { s: n.s, e: n.e, k: 'hv' as const, v: [n.hanja ? hanOf(d, n.hanja) : n.kind === 'name' ? n.vi[0] : romanize(text.slice(n.s, n.e))] };
  });
}

/** Từ gốc (đã bỏ trợ từ, vĩ tố) của một cụm viết liền. */
export function headKo(d: DictSet, w: string): string {
  return hasHangul(w) && !/\s/.test(w) ? analyze(d, w).head : w;
}

export function lookupKo(d: DictSet, q: string): Array<{ key: string; senses: Sense[] }> {
  const out: Array<{ key: string; senses: Sense[] }> = [];
  const push = (key: string) => {
    const v = d.vp.map.get(key);
    if (v !== undefined && !out.some((x) => x.key === key)) out.push({ key, senses: parseEntry(v) });
  };
  push(q);
  for (const w of q.split(/\s+/)) {
    if (!w) continue;
    const a = analyze(d, w);
    push(a.head);
    push(w);
    const v = asVerb(d, w);
    if (v) push(v.head);
    for (let len = w.length - 1; len >= 1; len--) push(w.slice(0, len));
    if (a.tail) push(a.tail);
  }
  return out.slice(0, 14);
}

/** Gợi ý tên riêng: cụm không có trong từ điển, hay đi với trợ từ. */
export function nameCandidatesKo(paras: string[], d: DictSet, known: (s: string) => boolean, minCount = 4): Array<{ zh: string; count: number }> {
  const counts = new Map<string, number>();
  const memo = new Map<string, string>();
  for (const p of paras)
    for (const w of p.match(/[가-힣]{2,}/g) ?? []) {
      let head = memo.get(w);
      if (head === undefined) {
        const a = analyze(d, w);
        memo.set(w, (head = a.kind === 'name' && a.head.length >= 2 && a.head.length <= 6 ? a.head : ''));
      }
      if (head) counts.set(head, (counts.get(head) ?? 0) + 1);
    }
  return [...counts]
    .filter(([w, c]) => c >= minCount && !known(w))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 80)
    .map(([zh, count]) => ({ zh, count }));
}
