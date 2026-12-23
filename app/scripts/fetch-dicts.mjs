// Tải bộ từ điển định dạng Quick Translator vào data/dicts/.
// Nguồn: github.com/duongden/script-vietphrase-translator (GPL-3.0) và CC-CEDICT (CC BY-SA 4.0).
// Dữ liệu chỉ được tải về máy, không nhúng vào mã nguồn app.
import { mkdir, writeFile, stat } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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

const force = process.argv.includes('--force');
await mkdir(outDir, { recursive: true });

for (const f of files) {
  const dest = path.join(outDir, f.out);
  if (!force) {
    try {
      const s = await stat(dest);
      if (s.size > 0) {
        console.log(`có sẵn  ${f.out} (${(s.size / 1e6).toFixed(2)} MB)`);
        continue;
      }
    } catch {}
  }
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

await writeFile(
  path.join(outDir, 'NGUON.md'),
  `# Nguồn từ điển

- VietPhrase.txt, Names.txt, ChinesePhienAmWords.txt, Pronouns.txt, rule.txt:
  https://github.com/duongden/script-vietphrase-translator — giấy phép GPL-3.0.
- cedict.txt: CC-CEDICT, https://www.mdbg.net/chinese/dictionary?page=cc-cedict — CC BY-SA 4.0.

Có thể chép thêm file QT khác vào thư mục này (LacViet.txt, ThieuChuu.txt, LuatNhan.txt, Names2.txt...).
`,
);
