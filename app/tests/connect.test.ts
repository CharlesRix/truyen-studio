// Kết nối tài khoản AI: bộ quản lý proxy + cầu nối cục bộ, chạy với một proxy giả lập.
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Connector } from '../src/electron/connector';
import { ProxyManager } from '../src/electron/proxy';

const MOCK = path.join(__dirname, 'fixtures', 'mock-proxy.mjs');
const SITE = 'https://truyen.example.test';

describe('kết nối tài khoản AI', () => {
  let dir: string;
  let proxy: ProxyManager;
  let connector: Connector;
  const opened: string[] = [];
  const asked: string[] = [];
  let allow = true;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'ts-proxy-'));
    proxy = new ProxyManager({ dataDir: dir, openExternal: (u) => void opened.push(u), command: [process.execPath, MOCK] });
    connector = new Connector({
      version: 'test',
      tokensFile: path.join(dir, 'tokens.json'),
      target: () => proxy.target(),
      accountCount: async () => (await proxy.status()).accounts.length,
      confirm: async (origin) => {
        asked.push(origin);
        return allow;
      },
      port: 0,
    });
    expect(await connector.start()).toBe(true);
  });

  afterAll(async () => {
    connector.stop();
    await proxy.stop();
    await rm(dir, { recursive: true, force: true });
  });

  const call = (route: string, init: RequestInit = {}) => fetch(`http://127.0.0.1:${connector.port}${route}`, init);

  it('cầu nối báo chưa chạy và từ chối khi proxy chưa bật', async () => {
    const hello = await (await call('/ts/hello')).json();
    expect(hello).toMatchObject({ app: 'truyen-studio', running: false, accounts: 0 });
    const res = await call('/v1/models', { headers: { Authorization: 'Bearer ' + connector.ownToken } });
    expect(res.status).toBe(503);
  });

  it('tự sinh cổng, khoá, cấu hình rồi chạy proxy', async () => {
    const st = await proxy.start();
    expect(st.error).toBe('');
    expect(st.running).toBe(true);
    expect(st.port).toBeGreaterThan(0);
    const config = await readFile(path.join(dir, 'config.yaml'), 'utf8');
    expect(config).toContain('host: "127.0.0.1"');
    expect(config).toContain(`port: ${st.port}`);
    expect(config).toContain('allow-remote: false');
    const state = JSON.parse(await readFile(path.join(dir, 'state.json'), 'utf8'));
    expect(state.apiKey).toMatch(/^ts-[0-9a-f]{48}$/);
    expect(state.secret).toMatch(/^[0-9a-f]{48}$/);
    expect(config).toContain(state.apiKey);
    // Khoá thật không bao giờ lộ ra ngoài trạng thái gửi cho giao diện.
    expect(JSON.stringify(st)).not.toContain(state.apiKey);
    expect(JSON.stringify(st)).not.toContain(state.secret);
  });

  it('đăng nhập: mở trang của nhà cung cấp, chờ xong thì thấy tài khoản', async () => {
    const r = await proxy.login('codex');
    expect(r.error).toBeUndefined();
    expect(r.ok).toBe(true);
    expect(opened.at(-1)).toMatch(/^https:\/\/login\.example\.test\/codex\?state=/);
    expect(r.status.accounts).toEqual([{ name: 'codex-nguoi.dung@example.test.json', provider: 'codex', email: 'nguoi.dung@example.test', status: undefined }]);
    const r2 = await proxy.login('anthropic');
    expect(r2.ok).toBe(true);
    expect(r2.status.accounts.map((a) => a.provider).sort()).toEqual(['anthropic', 'codex']);
  }, 20000);

  it('dịch vụ proxy không hỗ trợ thì ẩn đi; huỷ đăng nhập giữa chừng', async () => {
    const r = await proxy.login('gemini-cli');
    expect(r.ok).toBe(false);
    expect(r.status.providers).not.toContain('gemini-cli');
    expect((await proxy.login('linh-tinh')).ok).toBe(false);
    const pending = proxy.login('antigravity');
    setTimeout(() => proxy.cancelLogin(), 400);
    const c = await pending;
    expect(c.ok).toBe(false);
    expect(c.error).toContain('huỷ');
  }, 20000);

  it('cầu nối chuyển tiếp /v1 bằng khoá riêng, không cần biết khoá thật', async () => {
    const hello = await (await call('/ts/hello')).json();
    expect(hello).toMatchObject({ running: true, accounts: 2 });
    expect((await call('/v1/models')).status).toBe(401);
    expect((await call('/v1/models', { headers: { Authorization: 'Bearer sai-khoa' } })).status).toBe(401);
    const models = await call('/v1/models', { headers: { Authorization: 'Bearer ' + connector.ownToken } });
    expect(models.status).toBe(200);
    expect((await models.json()).data.map((m: { id: string }) => m.id)).toContain('gpt-5-codex');
    const chat = await call('/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + connector.ownToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'gpt-5-codex', messages: [{ role: 'user', content: '师兄' }] }),
    });
    expect((await chat.json()).choices[0].message.content).toBe('pong:师兄');
  });

  it('trang web phải được người dùng cho phép mới ghép nối được', async () => {
    expect((await call('/ts/pair', { method: 'POST' })).status).toBe(400);
    allow = false;
    expect((await call('/ts/pair', { method: 'POST', headers: { Origin: SITE } })).status).toBe(403);
    allow = true;
    const res = await call('/ts/pair', { method: 'POST', headers: { Origin: SITE } });
    expect(res.status).toBe(200);
    expect(res.headers.get('access-control-allow-origin')).toBe(SITE);
    const pair = await res.json();
    expect(pair.baseUrl).toBe(connector.baseUrl);
    expect(asked).toEqual([SITE, SITE]);
    // Lần sau không hỏi lại.
    const again = await (await call('/ts/pair', { method: 'POST', headers: { Origin: SITE } })).json();
    expect(again.apiKey).toBe(pair.apiKey);
    expect(asked.length).toBe(2);
    // Khoá của trang này dùng được từ đúng trang đó, trang khác thì không.
    expect((await call('/v1/models', { headers: { Authorization: 'Bearer ' + pair.apiKey, Origin: SITE } })).status).toBe(200);
    expect((await call('/v1/models', { headers: { Authorization: 'Bearer ' + pair.apiKey, Origin: 'https://ke-la.example.test' } })).status).toBe(401);
    // Trình duyệt hỏi trước (preflight) khi trang công khai gọi vào máy cục bộ.
    const pre = await call('/v1/chat/completions', { method: 'OPTIONS', headers: { Origin: SITE, 'Access-Control-Request-Method': 'POST' } });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-private-network')).toBe('true');
  });

  it('gỡ tài khoản và dừng proxy', async () => {
    const st = await proxy.removeAccount('codex-nguoi.dung@example.test.json');
    expect(st.accounts.map((a) => a.provider)).toEqual(['anthropic']);
    const off = await proxy.stop();
    expect(off.running).toBe(false);
    expect(proxy.target()).toBeNull();
    // Chạy lại vẫn giữ nguyên cổng và tài khoản đã đăng nhập.
    const on = await proxy.start();
    expect(on.running).toBe(true);
    expect(on.port).toBe(st.port);
    expect(on.accounts.length).toBe(1);
  }, 20000);
});
