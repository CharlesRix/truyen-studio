// Đóng gói một thư mục project .qtp thành một file .qtpkg để thả vào bản web.
// Dùng: tsx scripts/pack-qtp.ts <thư mục .qtp> [file .qtpkg]
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { packProject } from '../src/backend/export';
import { FsVault } from '../src/node/fsvault';

const dir = path.resolve(process.argv[2] ?? '');
if (!process.argv[2]) {
  console.error('Dùng: tsx scripts/pack-qtp.ts <thư mục .qtp> [file .qtpkg]');
  process.exit(1);
}
const out = path.resolve(process.argv[3] ?? dir.replace(/\.qtp$/i, '') + '.qtpkg');
const data = await packProject(new FsVault(dir));
await writeFile(out, data);
console.log(`Đã tạo ${out} (${(data.length / 1024 / 1024).toFixed(1)} MB)`);
