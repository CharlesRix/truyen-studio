// Máy chủ tĩnh tối giản để chạy bản web trên máy: node scripts/serve.mjs [--port 5174] [--host 127.0.0.1] [--dir dist/web]
// Bản web là các file tĩnh thuần — đưa lên bất kỳ hosting nào (kể cả thư mục con của một trang web) đều chạy.
import { createReadStream, existsSync, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (name, fallback) => {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.resolve(arg('dir', path.join(root, 'dist', 'web')));
const port = Number(arg('port', process.env.PORT ?? 5174));
const host = arg('host', '127.0.0.1');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.gz': 'application/octet-stream',
};

if (!existsSync(path.join(dir, 'index.html'))) {
  console.error(`Không thấy ${path.join(dir, 'index.html')} — chạy "npm run build:web" trước.`);
  process.exit(1);
}

http
  .createServer((req, res) => {
    let rel = decodeURIComponent((req.url ?? '/').split('?')[0]);
    if (rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(dir, rel));
    if (!file.startsWith(dir + path.sep) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Không tìm thấy');
    }
    const st = statSync(file);
    const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304);
      return res.end();
    }
    // File có mã băm trong tên (assets/) không bao giờ đổi nội dung; còn lại luôn hỏi lại máy chủ.
    const immutable = /[\\/]assets[\\/]/.test(file);
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': st.size,
      ETag: etag,
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    createReadStream(file).pipe(res);
  })
  .listen(port, host, () => console.log(`Truyện Studio (bản web) đang chạy tại http://${host === '0.0.0.0' ? 'localhost' : host}:${port}/`));
