// Quản lý "bộ kết nối tài khoản" (CLIProxyAPI) cho bản exe: tải về, sinh cấu hình (cổng, khoá),
// chạy ngầm, mở trang đăng nhập OAuth và theo dõi kết quả. Chỉ dùng Node thuần để test được không cần Electron.
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { unzipSync } from 'fflate';

export interface ProxyAccount {
  name: string;
  provider: string;
  email?: string;
  status?: string;
}

export interface ProxyStatus {
  installed: boolean;
  path: string;
  version: string;
  running: boolean;
  port: number;
  accounts: ProxyAccount[];
  providers: string[];
  error: string;
}

interface State {
  binary: string;
  version: string;
  port: number;
  apiKey: string;
  secret: string;
}

export interface ProxyDeps {
  /** Thư mục dữ liệu của app dành cho proxy (cấu hình, token đăng nhập, file chương trình). */
  dataDir: string;
  openExternal(url: string): void | Promise<void>;
  /** Lệnh thay thế để chạy proxy (dùng trong test): [chương trình, ...tham số]. */
  command?: string[];
  releaseApi?: string;
}

const RELEASE_API = 'https://api.github.com/repos/router-for-me/CLIProxyAPI/releases/latest';
const ALL_PROVIDERS = ['codex', 'anthropic', 'gemini-cli', 'antigravity'];
const TYPE_TO_PROVIDER: Record<string, string> = { claude: 'anthropic', anthropic: 'anthropic', codex: 'codex', openai: 'codex', gemini: 'gemini-cli', 'gemini-cli': 'gemini-cli', antigravity: 'antigravity' };

const token = (n = 24) => randomBytes(n).toString('hex');

function freePort(prefer?: number): Promise<number> {
  const tryPort = (port: number) =>
    new Promise<number>((resolve, reject) => {
      const srv = net.createServer();
      srv.once('error', reject);
      srv.listen(port, '127.0.0.1', () => {
        const got = (srv.address() as net.AddressInfo).port;
        srv.close(() => resolve(got));
      });
    });
  return prefer ? tryPort(prefer).catch(() => tryPort(0)) : tryPort(0);
}

export class ProxyManager {
  private state: State = { binary: '', version: '', port: 0, apiKey: '', secret: '' };
  private child: ChildProcess | null = null;
  private running = false;
  private error = '';
  private tail: string[] = [];
  private missing = new Set<string>();
  private loginAbort: (() => void) | null = null;
  private loaded: Promise<void> | null = null;
  private starting: Promise<ProxyStatus> | null = null;

  constructor(private deps: ProxyDeps) {}

  private file(...p: string[]) {
    return path.join(this.deps.dataDir, ...p);
  }

  private load(): Promise<void> {
    return (this.loaded ??= (async () => {
      await mkdir(this.deps.dataDir, { recursive: true });
      try {
        this.state = { ...this.state, ...JSON.parse(await readFile(this.file('state.json'), 'utf8')) };
      } catch {}
      if (!this.state.apiKey) this.state.apiKey = 'ts-' + token();
      if (!this.state.secret) this.state.secret = token();
      await this.save();
    })());
  }

  private save() {
    return writeFile(this.file('state.json'), JSON.stringify(this.state, null, 1), 'utf8');
  }

  private get installed() {
    return !!this.deps.command || (!!this.state.binary && existsSync(this.state.binary));
  }

  /** Địa chỉ và khoá thật của proxy — chỉ dùng nội bộ (cầu nối chuyển tiếp yêu cầu tới đây). */
  target(): { url: string; apiKey: string } | null {
    return this.running ? { url: `http://127.0.0.1:${this.state.port}`, apiKey: this.state.apiKey } : null;
  }

  private async mgmt(method: string, route: string, timeout = 8000): Promise<{ status: number; json: any }> {
    const res = await fetch(`http://127.0.0.1:${this.state.port}/v0/management${route}`, {
      method,
      headers: { Authorization: 'Bearer ' + this.state.secret },
      signal: AbortSignal.timeout(timeout),
    });
    let json: any = null;
    try {
      json = await res.json();
    } catch {}
    return { status: res.status, json };
  }

  private async accounts(): Promise<ProxyAccount[]> {
    if (!this.running) return [];
    try {
      const { status, json } = await this.mgmt('GET', '/auth-files');
      if (status !== 200) return [];
      const files: any[] = Array.isArray(json?.files) ? json.files : [];
      return files.map((f) => {
        const type = String(f.type ?? f.provider ?? f.oauth_provider ?? '').toLowerCase();
        return {
          name: String(f.name ?? f.id ?? ''),
          provider: TYPE_TO_PROVIDER[type] ?? type,
          email: f.email ? String(f.email) : f.account ? String(f.account) : undefined,
          status: f.disabled ? 'đã tắt' : f.status_message ? String(f.status_message) : f.status ? String(f.status) : undefined,
        };
      });
    } catch {
      return [];
    }
  }

  async status(): Promise<ProxyStatus> {
    await this.load();
    return {
      installed: this.installed,
      path: this.state.binary,
      version: this.state.version,
      running: this.running,
      port: this.running ? this.state.port : 0,
      accounts: await this.accounts(),
      providers: ALL_PROVIDERS.filter((p) => !this.missing.has(p)),
      error: this.error,
    };
  }

  /** Tải bản phát hành mới nhất từ GitHub, kiểm tra SHA-256 nếu có, giải nén file chương trình. */
  async install(): Promise<ProxyStatus> {
    await this.load();
    this.error = '';
    try {
      if (process.platform !== 'win32') throw new Error('Tự cài hiện chỉ hỗ trợ Windows — hãy tự tải CLIProxyAPI rồi bấm “Tôi đã có sẵn file”.');
      const headers = { 'User-Agent': 'truyen-studio', Accept: 'application/vnd.github+json' };
      const rel = await fetch(this.deps.releaseApi ?? RELEASE_API, { headers, signal: AbortSignal.timeout(20000) });
      if (!rel.ok) throw new Error(`GitHub trả lỗi ${rel.status} khi lấy thông tin bản phát hành.`);
      const info = (await rel.json()) as { tag_name: string; assets: Array<{ name: string; browser_download_url: string; size: number }> };
      const arch = process.arch === 'arm64' ? /arm64|aarch64/i : /amd64|x86_64|x64/i;
      const asset = info.assets.find((a) => /windows/i.test(a.name) && arch.test(a.name) && /\.zip$/i.test(a.name));
      if (!asset) throw new Error('Không thấy gói Windows trong bản phát hành mới nhất.');
      const dl = await fetch(asset.browser_download_url, { headers: { 'User-Agent': 'truyen-studio' }, signal: AbortSignal.timeout(180000) });
      if (!dl.ok) throw new Error(`Tải ${asset.name} thất bại (HTTP ${dl.status}).`);
      const zip = new Uint8Array(await dl.arrayBuffer());
      const sums = info.assets.find((a) => /checksums?\.txt$/i.test(a.name));
      if (sums) {
        const text = await (await fetch(sums.browser_download_url, { headers: { 'User-Agent': 'truyen-studio' }, signal: AbortSignal.timeout(20000) })).text();
        const line = text.split('\n').find((l) => l.trim().endsWith(asset.name));
        const want = line?.trim().split(/\s+/)[0]?.toLowerCase();
        const got = createHash('sha256').update(zip).digest('hex');
        if (want && want !== got) throw new Error('File tải về không khớp mã kiểm tra SHA-256 — đã huỷ cài đặt.');
      }
      const files = unzipSync(zip, { filter: (f) => /(^|\/)cli-proxy-api[^/]*\.exe$/i.test(f.name) });
      const name = Object.keys(files)[0];
      if (!name) throw new Error('Gói tải về không chứa cli-proxy-api.exe.');
      await this.stop();
      await mkdir(this.file('bin'), { recursive: true });
      const dest = this.file('bin', 'cli-proxy-api.exe');
      await writeFile(dest, files[name]);
      this.state.binary = dest;
      this.state.version = info.tag_name;
      await this.save();
      return this.start();
    } catch (e) {
      this.error = 'Chưa cài được bộ kết nối: ' + (e as Error).message;
      return this.status();
    }
  }

  /** Dùng file chương trình người dùng đã có sẵn. */
  async setBinary(file: string): Promise<ProxyStatus> {
    await this.load();
    if (!existsSync(file)) {
      this.error = 'Không thấy file đã chọn.';
      return this.status();
    }
    await this.stop();
    this.state.binary = file;
    this.state.version = '';
    await this.save();
    return this.start();
  }

  start(): Promise<ProxyStatus> {
    return (this.starting ??= this.doStart().finally(() => (this.starting = null)));
  }

  private async doStart(): Promise<ProxyStatus> {
    await this.load();
    if (this.running) return this.status();
    this.error = '';
    if (!this.installed) {
      this.error = 'Chưa cài bộ kết nối tài khoản.';
      return this.status();
    }
    try {
      this.state.port = await freePort(this.state.port || undefined);
      await this.save();
      await mkdir(this.file('auth'), { recursive: true });
      const q = (s: string) => JSON.stringify(s.replace(/\\/g, '/'));
      // Viết lại cấu hình mỗi lần chạy: proxy tự thay khoá quản lý bằng mã băm sau khi khởi động.
      const config = [
        '# File này do Truyện Studio tự sinh — đừng sửa tay, sẽ bị ghi đè.',
        'host: "127.0.0.1"',
        `port: ${this.state.port}`,
        `auth-dir: ${q(this.file('auth'))}`,
        'api-keys:',
        `  - ${JSON.stringify(this.state.apiKey)}`,
        'remote-management:',
        '  allow-remote: false',
        `  secret-key: ${JSON.stringify(this.state.secret)}`,
        '  disable-control-panel: true',
        'debug: false',
        '',
      ].join('\n');
      const configPath = this.file('config.yaml');
      await writeFile(configPath, config, 'utf8');
      const [cmd, ...args] = this.deps.command ?? [this.state.binary];
      if (process.platform !== 'win32' && !this.deps.command) await chmod(cmd, 0o755).catch(() => {});
      this.tail = [];
      const child = spawn(cmd, [...args, '--config', configPath], { cwd: this.deps.dataDir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
      this.child = child;
      const keep = (d: Buffer) => {
        this.tail.push(...d.toString('utf8').split(/\r?\n/).filter(Boolean));
        if (this.tail.length > 40) this.tail.splice(0, this.tail.length - 40);
      };
      child.stdout?.on('data', keep);
      child.stderr?.on('data', keep);
      let exited = false;
      child.once('error', (e) => {
        exited = true;
        this.error = 'Không chạy được bộ kết nối: ' + e.message;
      });
      child.once('exit', (code) => {
        exited = true;
        if (this.child === child) {
          this.child = null;
          if (this.running || code) this.error = `Bộ kết nối đã dừng (mã ${code}). ${this.tail.slice(-3).join(' | ')}`.trim();
          this.running = false;
        }
      });
      const deadline = Date.now() + 25000;
      while (Date.now() < deadline && !exited) {
        try {
          const res = await fetch(`http://127.0.0.1:${this.state.port}/v1/models`, { headers: { Authorization: 'Bearer ' + this.state.apiKey }, signal: AbortSignal.timeout(1500) });
          if (res.status < 500) {
            this.running = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 300));
      }
      if (!this.running && !exited) {
        child.kill();
        this.error = 'Bộ kết nối không phản hồi sau 25 giây. ' + this.tail.slice(-3).join(' | ');
      }
    } catch (e) {
      this.error = 'Không khởi động được bộ kết nối: ' + (e as Error).message;
    }
    return this.status();
  }

  async stop(): Promise<ProxyStatus> {
    this.loginAbort?.();
    const child = this.child;
    this.child = null;
    this.running = false;
    if (child && child.exitCode === null) {
      await new Promise<void>((resolve) => {
        child.once('exit', () => resolve());
        child.kill();
        setTimeout(resolve, 3000);
      });
    }
    return this.status();
  }

  /** Mở trang đăng nhập của nhà cung cấp trong trình duyệt hệ thống và chờ kết quả. */
  async login(provider: string): Promise<{ ok: boolean; error?: string; status: ProxyStatus }> {
    const fail = async (error: string) => ({ ok: false, error, status: await this.status() });
    if (!ALL_PROVIDERS.includes(provider)) return fail('Không rõ dịch vụ cần đăng nhập.');
    if (!this.running) await this.start();
    if (!this.running) return fail(this.error || 'Bộ kết nối chưa chạy.');
    this.loginAbort?.();
    let res: { status: number; json: any };
    try {
      res = await this.mgmt('GET', `/${provider}-auth-url?is_webui=true`, 20000);
    } catch (e) {
      return fail('Không gọi được bộ kết nối: ' + (e as Error).message);
    }
    if (res.status === 404) {
      this.missing.add(provider);
      return fail('Bản CLIProxyAPI đang cài không hỗ trợ đăng nhập dịch vụ này.');
    }
    if (res.status !== 200 || !res.json?.url) return fail(res.json?.error ? String(res.json.error) : `Bộ kết nối trả lỗi ${res.status}.`);
    const state = String(res.json.state ?? '');
    await this.deps.openExternal(String(res.json.url));
    let aborted = false;
    this.loginAbort = () => (aborted = true);
    const deadline = Date.now() + 5 * 60_000;
    try {
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1500));
        if (aborted) {
          await this.mgmt('DELETE', `/oauth-session?state=${encodeURIComponent(state)}`).catch(() => {});
          return fail('Đã huỷ đăng nhập.');
        }
        if (!this.running) return fail(this.error || 'Bộ kết nối đã dừng giữa chừng.');
        const st = await this.mgmt('GET', `/get-auth-status?state=${encodeURIComponent(state)}`).catch(() => null);
        const s = String(st?.json?.status ?? '');
        if (s === 'ok') return { ok: true, status: await this.status() };
        if (s === 'error') return fail(String(st?.json?.error ?? 'Đăng nhập thất bại.'));
      }
      return fail('Quá 5 phút chưa thấy đăng nhập xong — hãy thử lại.');
    } finally {
      this.loginAbort = null;
    }
  }

  cancelLogin() {
    this.loginAbort?.();
  }

  async removeAccount(name: string): Promise<ProxyStatus> {
    if (this.running) await this.mgmt('DELETE', `/auth-files?name=${encodeURIComponent(name)}`).catch(() => {});
    return this.status();
  }
}
