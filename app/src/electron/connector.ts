// Cầu nối cục bộ (127.0.0.1): chuyển tiếp yêu cầu AI từ app (bản exe hoặc trang web đã được cho phép)
// tới bộ kết nối tài khoản, tự gắn khoá thật. Nhờ vậy người dùng không phải nhập địa chỉ hay khoá.
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { Readable } from 'node:stream';

export const CONNECTOR_PORT = 47831;

export interface ConnectorDeps {
  version: string;
  tokensFile: string;
  /** Địa chỉ + khoá thật của proxy, null nếu proxy chưa chạy. */
  target(): { url: string; apiKey: string } | null;
  accountCount(): Promise<number>;
  /** Hỏi người dùng có cho trang web `origin` dùng tài khoản AI không. */
  confirm(origin: string): Promise<boolean>;
  port?: number;
}

export class Connector {
  private tokens: Record<string, string> = {};
  private server: http.Server | null = null;
  /** Khoá riêng của chính bản exe. */
  readonly ownToken = 'ts-' + randomBytes(24).toString('hex');
  port = 0;

  constructor(private deps: ConnectorDeps) {}

  get baseUrl() {
    return `http://127.0.0.1:${this.port}/v1`;
  }

  private async saveTokens() {
    await writeFile(this.deps.tokensFile, JSON.stringify(this.tokens, null, 1), 'utf8').catch(() => {});
  }

  async start(): Promise<boolean> {
    try {
      this.tokens = JSON.parse(await readFile(this.deps.tokensFile, 'utf8'));
    } catch {}
    const server = http.createServer((req, res) => void this.handle(req, res).catch((e) => this.json(res, 500, { error: String(e?.message ?? e) })));
    return new Promise((resolve) => {
      server.once('error', () => resolve(false));
      server.listen(this.deps.port ?? CONNECTOR_PORT, '127.0.0.1', () => {
        this.server = server;
        this.port = (server.address() as { port: number }).port;
        resolve(true);
      });
    });
  }

  stop() {
    this.server?.close();
    this.server = null;
  }

  private json(res: http.ServerResponse, status: number, body: unknown) {
    if (!res.headersSent) res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(body));
  }

  private async handle(req: http.IncomingMessage, res: http.ServerResponse) {
    // Chỉ nhận yêu cầu gọi tới đúng địa chỉ máy này (chống DNS rebinding).
    const host = String(req.headers.host ?? '').replace(/:\d+$/, '');
    if (host !== '127.0.0.1' && host !== 'localhost') return this.json(res, 403, { error: 'forbidden' });
    const origin = String(req.headers.origin ?? '');
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Access-Control-Max-Age', '600');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      return res.end();
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    if (url.pathname === '/ts/hello') {
      return this.json(res, 200, { app: 'truyen-studio', version: this.deps.version, running: !!this.deps.target(), accounts: await this.deps.accountCount() });
    }
    if (url.pathname === '/ts/pair' && req.method === 'POST') {
      if (!/^https?:\/\//.test(origin)) return this.json(res, 400, { error: 'Thiếu nguồn gốc trang web.' });
      if (!this.tokens[origin]) {
        if (!(await this.deps.confirm(origin))) return this.json(res, 403, { error: 'Bạn đã từ chối trong cửa sổ Truyện Studio.' });
        this.tokens[origin] = 'ts-' + randomBytes(24).toString('hex');
        await this.saveTokens();
      }
      return this.json(res, 200, { baseUrl: this.baseUrl, apiKey: this.tokens[origin] });
    }
    if (url.pathname.startsWith('/v1/')) {
      const auth = String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
      const allowed = auth === this.ownToken || (!!origin && this.tokens[origin] === auth) || (!origin && Object.values(this.tokens).includes(auth));
      if (!auth || !allowed) return this.json(res, 401, { error: 'Khoá không hợp lệ — hãy bấm “Kết nối” lại trong Cài đặt → Kết nối AI.' });
      const target = this.deps.target();
      if (!target) return this.json(res, 503, { error: 'Bộ kết nối tài khoản chưa chạy — mở Truyện Studio bản máy tính, vào Cài đặt → Kết nối AI.' });
      const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
      const upstream = await fetch(target.url + url.pathname + url.search, {
        method: req.method,
        headers: { Authorization: 'Bearer ' + target.apiKey, ...(req.headers['content-type'] ? { 'Content-Type': String(req.headers['content-type']) } : {}) },
        body: hasBody ? (Readable.toWeb(req) as unknown as BodyInit) : undefined,
        // @ts-expect-error — Node cần cờ này khi thân yêu cầu là luồng.
        duplex: hasBody ? 'half' : undefined,
      });
      res.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') ?? 'application/json' });
      if (!upstream.body) return res.end();
      Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream).pipe(res);
      return;
    }
    return this.json(res, 404, { error: 'not found' });
  }
}
