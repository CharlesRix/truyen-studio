// Proxy giả lập cho test: nói đúng phần giao thức CLIProxyAPI mà app dùng
// (đọc config.yaml do app sinh, /v1 cần khoá API, /v0/management cần khoá quản lý, đăng nhập OAuth giả).
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const configPath = process.argv[process.argv.indexOf('--config') + 1];
const text = readFileSync(configPath, 'utf8');
const pick = (re) => JSON.parse(re.exec(text)[1]);
const port = Number(/^port:\s*(\d+)/m.exec(text)[1]);
const apiKey = pick(/^api-keys:\s*\n\s*-\s*(".*")/m);
const secret = pick(/^\s*secret-key:\s*(".*")/m);
const authDir = pick(/^auth-dir:\s*(".*")/m);
mkdirSync(authDir, { recursive: true });

const polls = new Map();
const send = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
};
const bearer = (req) => String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');

http
  .createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const p = url.pathname;
    if (p.startsWith('/v1/')) {
      if (bearer(req) !== apiKey) return send(res, 401, { error: 'Missing API key' });
      if (p === '/v1/models') return send(res, 200, { data: [{ id: 'gpt-5-codex' }, { id: 'claude-sonnet-4-5' }] });
      if (p === '/v1/chat/completions' && req.method === 'POST') {
        let raw = '';
        req.on('data', (d) => (raw += d));
        req.on('end', () => {
          const body = JSON.parse(raw);
          send(res, 200, { choices: [{ message: { role: 'assistant', content: 'pong:' + body.messages.at(-1).content } }] });
        });
        return;
      }
      return send(res, 404, { error: 'not found' });
    }
    if (p.startsWith('/v0/management/')) {
      if (bearer(req) !== secret) return send(res, 401, { error: 'invalid management key' });
      const route = p.slice('/v0/management/'.length);
      const m = /^(codex|anthropic|antigravity)-auth-url$/.exec(route);
      if (m) {
        const state = m[1] + '-' + Date.now();
        polls.set(state, { provider: m[1], n: 0 });
        return send(res, 200, { status: 'ok', url: `https://login.example.test/${m[1]}?state=${state}`, state });
      }
      if (route === 'get-auth-status') {
        const s = polls.get(url.searchParams.get('state'));
        if (!s) return send(res, 200, { status: 'error', error: 'unknown state' });
        if (s.provider === 'antigravity') return send(res, 200, { status: 'wait' });
        if (s.n++ < 1) return send(res, 200, { status: 'wait' });
        const type = s.provider === 'anthropic' ? 'claude' : s.provider;
        writeFileSync(path.join(authDir, `${type}-nguoi.dung@example.test.json`), JSON.stringify({ type, email: 'nguoi.dung@example.test' }));
        return send(res, 200, { status: 'ok' });
      }
      if (route === 'oauth-session' && req.method === 'DELETE') {
        polls.delete(url.searchParams.get('state'));
        return send(res, 200, { status: 'ok' });
      }
      if (route === 'auth-files' && req.method === 'GET') {
        const files = readdirSync(authDir)
          .filter((f) => f.endsWith('.json'))
          .map((name) => ({ name, ...JSON.parse(readFileSync(path.join(authDir, name), 'utf8')) }));
        return send(res, 200, { files });
      }
      if (route === 'auth-files' && req.method === 'DELETE') {
        rmSync(path.join(authDir, path.basename(url.searchParams.get('name') ?? '')), { force: true });
        return send(res, 200, { status: 'ok' });
      }
      return send(res, 404, { error: 'not found' });
    }
    send(res, 404, { error: 'not found' });
  })
  .listen(port, '127.0.0.1', () => console.log('mock proxy listening on', port));
