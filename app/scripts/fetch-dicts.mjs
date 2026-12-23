// Tải bộ từ điển định dạng Quick Translator vào data/dicts/.
// Nguồn tiếng Trung: github.com/duongden/script-vietphrase-translator (GPL-3.0) và CC-CEDICT (CC BY-SA 4.0).
// Nguồn tiếng Anh: Wiktionary tiếng Việt, bản trích của kaikki.org (CC BY-SA 4.0).
// Nguồn tiếng Hàn: Từ điển tiếng Hàn cơ sở của Viện Quốc ngữ Quốc gia Hàn Quốc (CC BY-SA 2.0 KR).
// Dữ liệu chỉ được tải về máy, không nhúng vào mã nguồn app.
import { createWriteStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEnViet, buildKoViet } from './lang-dicts.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'data', 'dicts');
const BASE = 'https://raw.githubusercontent.com/duongden/script-vietphrase-translator/main/';

const files = [
  { url: BASE + 'Vietphrase.txt', out: 'VietPhrase.txt' },
  { url: BASE + 'Names.txt', out: 'Names.txt' },
  { url: BASE + 'ChinesePhienAmWords.txt', out: 'ChinesePhienAmWords.txt' },
  { url: BASE + 'Pronouns.txt', out: 'Pronouns.txt' },
  { url: BASE + 'rule.txt', out: 'rule.txt' },
  {
    url: 'https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz',
    out: 'cedict.txt',
    gunzip: true,
    optional: true,
  },
];

// Hai từ điển này được dựng lại từ dữ liệu gốc; file gốc chỉ nằm tạm trên đĩa rồi xoá.
const built = [
  { url: 'https://kaikki.org/viwiktionary/raw-wiktextract-data.jsonl.gz', out: 'EnViet.txt', build: buildEnViet },
  {
    url: 'https://huggingface.co/datasets/hac541309/basic_korean_dict/resolve/1ba29964518a8e859e5898cdeacfc46ff8215a60/data/train-00000-of-00001-5af3bc601874131d.parquet',
    out: 'KoViet.txt',
    build: buildKoViet,
  },
];

const force = process.argv.includes('--force');
await mkdir(outDir, { recursive: true });

async function have(name) {
  if (force) return false;
  const s = await stat(path.join(outDir, name)).catch(() => null);
  if (!s?.size) return false;
  console.log(`có sẵn  ${name} (${(s.size / 1e6).toFixed(2)} MB)`);
  return true;
}

for (const f of files) {
  if (await have(f.out)) continue;
  const dest = path.join(outDir, f.out);
  try {
    const res = await fetch(f.url, { headers: { 'User-Agent': 'dict-fetcher' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    let buf = Buffer.from(await res.arrayBuffer());
    if (f.gunzip) buf = gunzipSync(buf);
    await writeFile(dest, buf);
    console.log(`đã tải  ${f.out} (${(buf.length / 1e6).toFixed(2)} MB)`);
  } catch (e) {
    console.log(`${f.optional ? 'bỏ qua' : 'LỖI   '}  ${f.out}: ${e.message}`);
    if (!f.optional) process.exitCode = 1;
  }
}

for (const f of built) {
  if (await have(f.out)) continue;
  const tmp = path.join(outDir, f.out + '.goc');
  try {
    console.log(`đang tải dữ liệu gốc của ${f.out}…`);
    const res = await fetch(f.url, { headers: { 'User-Agent': 'dict-fetcher' } });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(tmp));
    const text = await f.build(tmp);
    if (text.split('\n').length < 1000) throw new Error('dữ liệu gốc đổi định dạng, không đọc được');
    await writeFile(path.join(outDir, f.out), text);
    console.log(`đã dựng ${f.out} (${text.split('\n').length.toLocaleString('vi')} mục)`);
  } catch (e) {
    // Thiếu hai file này app vẫn dịch được truyện Trung.
    console.log(`bỏ qua  ${f.out}: ${e.message}`);
  } finally {
    await rm(tmp, { force: true });
  }
}

await writeFile(
  path.join(outDir, 'NGUON.md'),
  `# Nguồn từ điển

- VietPhrase.txt, Names.txt, ChinesePhienAmWords.txt, Pronouns.txt, rule.txt:
  https://github.com/duongden/script-vietphrase-translator — giấy phép GPL-3.0.
- cedict.txt: CC-CEDICT, https://www.mdbg.net/chinese/dictionary?page=cc-cedict — CC BY-SA 4.0.
- EnViet.txt: rút gọn từ Wiktionary tiếng Việt (https://vi.wiktionary.org), qua bản trích https://kaikki.org/viwiktionary/ — CC BY-SA 4.0.
  Đã lọc các mục tiếng Anh, bỏ ví dụ và chú thích, đổi sang dạng “từ=nghĩa”.
- KoViet.txt: rút gọn từ Từ điển tiếng Hàn cơ sở (한국어기초사전, https://krdict.korean.go.kr) của Viện Quốc ngữ Quốc gia Hàn Quốc,
  qua bộ dữ liệu https://huggingface.co/datasets/hac541309/basic_korean_dict — CC BY-SA 2.0 KR.
  Đã giữ phần dịch tiếng Việt, bỏ ví dụ, đổi sang dạng “từ=nghĩa”.

Có thể chép thêm file QT khác vào thư mục này (LacViet.txt, ThieuChuu.txt, LuatNhan.txt, Names2.txt...).
`,
);
