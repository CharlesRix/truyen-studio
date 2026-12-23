// Dựng từ điển Anh–Việt và Hàn–Việt từ dữ liệu mở.
//   EnViet.txt  từ   = {pos} nghĩa/nghĩa ‖ {pos} nghĩa…      hoặc  từ = @nguyên_dạng
//   KoViet.txt  từ   = {pos:漢字~dạng chia,…} nghĩa/nghĩa ‖ …
// pos: n danh từ · v động từ · a tính từ · d trạng từ · m định từ · p đại từ · u số từ · g giới từ ·
//      c liên từ · i thán từ · t trợ từ · e vĩ tố · b trợ động từ · f phụ tố · x khác
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { createGunzip } from 'node:zlib';
import { asyncBufferFromFile, parquetReadObjects } from 'hyparquet';

const MAX_SENSES = 10;

/** Tách ở dấu , ; / nằm ngoài ngoặc. */
function splitGloss(gloss) {
  const s = gloss.replace(/\s*\.?\s*\*[\s\S]*$/, ''); // ví dụ dính vào nghĩa: "tìm kiếm. *#: to look for trouble — …"
  const out = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth++;
    if ((ch === ')' || ch === ']') && depth) depth--;
    if (!depth && /[,;/]/.test(ch)) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

function cleanItem(s) {
  return s
    .replace(/^([^:]{2,24}):\s.*$/, '$1') // "mắt: cơ quan thị giác…"
    .replace(/\([^()]*\)|\[[^[\]]*\]/g, ' ')
    .replace(/[‖={}@()[\]]/g, ' ')
    .replace(/\.{2,}|…/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.:,–-]+|[\s.:,–-]+$/g, '')
    .trim();
}

/** Bỏ chữ hoa đầu câu của định nghĩa, giữ nguyên tên riêng (Pháp, Hà Nội). */
function lowerFirst(s, sentence) {
  return sentence && /^\p{Lu}\p{Ll}*(?:\s|$)/u.test(s) && !/^\p{Lu}\S*\s+\p{Lu}/u.test(s) ? s[0].toLocaleLowerCase('vi') + s.slice(1) : s;
}

function addAll(list, items) {
  for (const it of items) if (it && it.length <= 60 && !list.includes(it) && list.length < MAX_SENSES) list.push(it);
}

const EN_POS = {
  noun: 'n', name: 'n', verb: 'v', adj: 'a', adv: 'd', prep: 'g', conj: 'c', pron: 'p', intj: 'i', num: 'u', det: 'm', article: 'm', phrase: 'x', proverb: 'x', prefix: 'f', suffix: 'f',
};
const FORM_OF = /(?:quá khứ|phân từ|số nhiều|ngôi thứ ba|hiện tại|so sánh|dạng|biến thể|cách viết).{0,60}?\bcủa\s+(?:động từ\s+|từ\s+)?["“']?([A-Za-z][A-Za-z' -]*[A-Za-z])["”']?\.?$/i;
const EN_WORD = /^[A-Za-z][A-Za-z'’. -]*$/;

/** Bản trích Wiktionary tiếng Việt (kaikki.org, JSONL nén gzip) → EnViet.txt */
export async function buildEnViet(file) {
  const words = new Map(); // từ → Map(pos → nghĩa[])
  const forms = new Map();
  const phrases = new Map();
  const rl = createInterface({ input: createReadStream(file).pipe(createGunzip()), crlfDelay: Infinity });
  for await (const line of rl) {
    if (!line.includes('"lang_code": "en"')) continue;
    const d = JSON.parse(line);
    if (d.lang_code !== 'en' || !d.word) continue;
    const word = d.word.replace(/’/g, "'").trim();
    if (!EN_WORD.test(word) || word.length > 48) continue;
    const pos = EN_POS[d.pos] ?? 'x';
    const proper = d.pos === 'name';
    for (const s of d.senses ?? []) {
      const gloss = (s.glosses ?? []).at(-1) ?? '';
      const lemma = s.form_of?.[0]?.word ?? FORM_OF.exec(gloss)?.[1];
      if (lemma) {
        const l = lemma.trim();
        if (l !== word && EN_WORD.test(l) && !forms.has(word)) forms.set(word, l);
        continue;
      }
      if (!gloss || /^(?:xem|như)\s/i.test(gloss)) continue;
      let byPos = words.get(word);
      if (!byPos) words.set(word, (byPos = new Map()));
      let list = byPos.get(pos);
      if (!list) byPos.set(pos, (list = []));
      addAll(list, splitGloss(gloss).map((x, i) => lowerFirst(cleanItem(x), i === 0 && !proper)));
    }
    // Thành ngữ, cụm động từ nằm trong mục từ: "to look about" → "look about".
    for (const r of d.related ?? []) {
      const key = String(r.word ?? '').replace(/’/g, "'").replace(/^to\s+(?!the\b|an?\b|one\b|my\b|his\b)/, '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!key.includes(' ') || !EN_WORD.test(key) || key.length > 48) continue;
      const verb = /^to\s/.test(r.word);
      const items = [r.sense, ...(r.senses ?? [])].filter((x) => typeof x === 'string').flatMap((x) => (/^(?:xem|như)\s/i.test(x) ? [] : splitGloss(x).map((y, i) => lowerFirst(cleanItem(y), i === 0))));
      if (!items.some(Boolean)) continue;
      let p = phrases.get(key);
      if (!p) phrases.set(key, (p = { pos: verb ? 'v' : 'x', list: [] }));
      addAll(p.list, items);
    }
  }
  const out = [];
  for (const [w, byPos] of words) {
    const parts = [...byPos].filter(([, l]) => l.length).map(([p, l]) => `{${p}} ${l.join('/')}`);
    if (parts.length) out.push([w, parts.join(' ‖ ')]);
  }
  const have = new Set(out.map(([w]) => w.toLowerCase()));
  for (const [w, p] of phrases) if (!have.has(w)) out.push([w, `{${p.pos}} ${p.list.join('/')}`]);
  const all = new Set(out.map(([w]) => w));
  for (const [w, l] of forms) if (!all.has(w) && all.has(l)) out.push([w, '@' + l]);
  out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return `# Anh–Việt, trích từ Wiktionary tiếng Việt (vi.wiktionary.org) qua kaikki.org — CC BY-SA 4.0\n` + out.map(([k, v]) => `${k}=${v}`).join('\n') + '\n';
}

const KO_POS = {
  명사: 'n', '의존 명사': 'n', 동사: 'v', '보조 동사': 'b', 형용사: 'a', '보조 형용사': 'b', 부사: 'd', 관형사: 'm', 대명사: 'p', 수사: 'u', 감탄사: 'i', 조사: 't', 어미: 'e', 접사: 'f',
};
const LEVEL = { 초급: 0, 중급: 1, 고급: 2 };

/** 한국어기초사전 (bản parquet trên Hugging Face, một cột "text") → KoViet.txt */
export async function buildKoViet(file) {
  const rows = await parquetReadObjects({ file: await asyncBufferFromFile(file), columns: ['text'] });
  const words = new Map(); // từ → các nhóm {pos, hanja, forms, rank, list}
  const field = (x, k) => {
    const m = new RegExp(`(?:^|, )${k}: ([^]*?)(?=, [가-힣 ]{2,20}: |$)`).exec(x);
    return m ? m[1].trim() : '';
  };
  for (const { text } of rows) {
    const vi = field(text, '베트남어 대역어');
    if (!vi) continue;
    const word = field(text, '표제어').replace(/\^/g, '').trim();
    if (!word || /[={}]/.test(word)) continue;
    const pos = KO_POS[field(text, '품사')] ?? 'x';
    const items = splitGloss(vi).map(cleanItem);
    if (/^\(\s*không có/i.test(vi) || !items.some(Boolean)) continue;
    const origin = field(text, '원어');
    const hanja = /^[㐀-鿿豈-﫿]+$/.test(origin.replace(/하다$|되다$|[가-힣-]/g, '')) ? origin.replace(/[^㐀-鿿豈-﫿]/g, '') : '';
    let groups = words.get(word);
    if (!groups) words.set(word, (groups = []));
    let g = groups.find((x) => x.pos === pos && x.hanja === hanja);
    if (!g) groups.push((g = { pos, hanja, forms: [], rank: 9, list: [] }));
    g.rank = Math.min(g.rank, LEVEL[field(text, '어휘 등급')] ?? 3);
    addAll(g.list, items);
    if ((pos === 'v' || pos === 'a') && !g.forms.length)
      g.forms = [...new Set(field(text, '활용').replace(/\[[^\]]*\]/g, ' ').match(/[가-힣]+/g) ?? [])].slice(0, 8);
  }
  const keys = [...words.keys()].sort();
  return (
    `# Hàn–Việt, trích từ 한국어기초사전 (Viện Quốc ngữ Quốc gia Hàn Quốc, krdict.korean.go.kr) — CC BY-SA 2.0 KR\n` +
    keys
      .map((k) => {
        const gs = words.get(k).sort((a, b) => a.rank - b.rank);
        return `${k}=` + gs.map((g) => `{${g.pos}${g.hanja ? ':' + g.hanja : ''}${g.forms.length ? '~' + g.forms.join(',') : ''}} ${g.list.join('/')}`).join(' ‖ ');
      })
      .join('\n') +
    '\n'
  );
}
