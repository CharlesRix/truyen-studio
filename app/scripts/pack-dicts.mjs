// Nén bộ từ điển gốc (data/dicts/*.txt) thành các file .gz cho bản web, kèm index.json.
// Kết quả nằm ở src/ui/public/dicts — Vite chép nguyên sang bản build.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'data', 'dicts');
const dest = path.join(root, 'src', 'ui', 'public', 'dicts');

if (!existsSync(src)) {
  console.error('Chưa có data/dicts — chạy "npm run fetch-dicts" trước.');
  process.exit(1);
}
const names = (await readdir(src)).filter((n) => /\.txt$/i.test(n)).sort((a, b) => a.localeCompare(b));
const hash = createHash('sha1');
const stats = [];
for (const n of names) {
  const s = await stat(path.join(src, n));
  hash.update(`${n}:${s.size}:${Math.floor(s.mtimeMs)};`);
  stats.push([n, s]);
}
const version = hash.digest('hex').slice(0, 12);

// Bỏ qua nếu bản nén hiện có vẫn khớp nguồn.
try {
  const cur = JSON.parse(await readFile(path.join(dest, 'index.json'), 'utf8'));
  if (cur.version === version && cur.files.every((f) => existsSync(path.join(dest, f.file)))) {
    console.log(`Từ điển web đã mới (${cur.files.length} file, phiên bản ${version}).`);
    process.exit(0);
  }
} catch {}

await rm(dest, { recursive: true, force: true });
await mkdir(dest, { recursive: true });
const files = [];
let rawTotal = 0;
let gzTotal = 0;
for (const [n, s] of stats) {
  const gz = gzipSync(await readFile(path.join(src, n)), { level: 9 });
  await writeFile(path.join(dest, n + '.gz'), gz);
  files.push({ name: n, file: n + '.gz', size: s.size });
  rawTotal += s.size;
  gzTotal += gz.length;
}
await writeFile(path.join(dest, 'index.json'), JSON.stringify({ version, files }, null, 1));
for (const extra of ['NGUON.md']) if (existsSync(path.join(src, extra))) await copyFile(path.join(src, extra), path.join(dest, extra));
console.log(`Đã nén ${files.length} file từ điển: ${(rawTotal / 1048576).toFixed(1)} MB → ${(gzTotal / 1048576).toFixed(1)} MB (phiên bản ${version}).`);
