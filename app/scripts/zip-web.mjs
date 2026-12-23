// Gói thư mục dist/web thành release/truyen-studio-web.zip để chép lên hosting.
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'dist', 'web');
if (!existsSync(path.join(dir, 'index.html'))) {
  console.error('Chưa có dist/web — chạy "npm run build:web" trước.');
  process.exit(1);
}
const files = {};
const walk = async (rel) => {
  for (const n of await readdir(path.join(dir, rel))) {
    const r = rel ? rel + '/' + n : n;
    if ((await stat(path.join(dir, r))).isDirectory()) await walk(r);
    // File .gz đã nén sẵn: lưu nguyên, không nén lại.
    else files[r] = [new Uint8Array(await readFile(path.join(dir, r))), { level: r.endsWith('.gz') ? 0 : 6 }];
  }
};
await walk('');
const out = path.join(root, 'release', 'truyen-studio-web.zip');
await mkdir(path.dirname(out), { recursive: true });
const zip = zipSync(files);
await writeFile(out, zip);
console.log(`Đã tạo ${out} (${(zip.length / 1048576).toFixed(1)} MB, ${Object.keys(files).length} file)`);
