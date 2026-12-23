// Cầu nối tới phần "máy tính" của app: bản exe tự chạy proxy AI và lo đăng nhập tài khoản;
// bản web kết nối tới bản exe đang mở trên cùng máy (qua cổng cục bộ) để dùng chung tài khoản.

export interface ProxyAccount {
  name: string;
  provider: string;
  email?: string;
  status?: string;
}

export interface ProxyStatus {
  /** Đã có file chương trình proxy trên máy. */
  installed: boolean;
  path: string;
  version: string;
  running: boolean;
  port: number;
  accounts: ProxyAccount[];
  /** Những dịch vụ mà bản proxy đang cài hỗ trợ đăng nhập. */
  providers: string[];
  error: string;
}

export interface NativeApi {
  ai: {
    status(): Promise<ProxyStatus>;
    install(): Promise<ProxyStatus>;
    choose(): Promise<ProxyStatus>;
    start(): Promise<ProxyStatus>;
    stop(): Promise<ProxyStatus>;
    login(provider: string): Promise<{ ok: boolean; error?: string; status: ProxyStatus }>;
    cancelLogin(): Promise<void>;
    removeAccount(name: string): Promise<ProxyStatus>;
    /** Địa chỉ và khoá mà app dùng để gọi AI (do bản exe tự sinh). */
    endpoint(): Promise<{ baseUrl: string; apiKey: string }>;
  };
}

export const native: NativeApi | null = (globalThis as unknown as { tsNative?: NativeApi }).tsNative ?? null;

export const PROVIDERS: Array<{ id: string; label: string; hint: string }> = [
  { id: 'codex', label: 'ChatGPT (Codex)', hint: 'tài khoản ChatGPT Plus/Pro' },
  { id: 'anthropic', label: 'Claude', hint: 'tài khoản Claude Pro/Max' },
  { id: 'gemini-cli', label: 'Gemini', hint: 'tài khoản Google (Gemini CLI)' },
  { id: 'antigravity', label: 'Google Antigravity', hint: 'tài khoản Google' },
];

/** Cổng cố định mà bản exe mở cho bản web kết nối. */
export const CONNECTOR = 'http://127.0.0.1:47831';

export interface ConnectorInfo {
  app: string;
  version: string;
  running: boolean;
  accounts: number;
}

async function fetchJson<T>(url: string, init?: RequestInit, timeout = 2500): Promise<T> {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.error ?? `HTTP ${res.status}`);
  return json as T;
}

/** Bản exe có đang mở trên máy này không. */
export async function connectorHello(): Promise<ConnectorInfo | null> {
  try {
    const info = await fetchJson<ConnectorInfo>(CONNECTOR + '/ts/hello');
    return info?.app === 'truyen-studio' ? info : null;
  } catch {
    return null;
  }
}

/** Xin bản exe cấp quyền dùng AI cho trang web này (người dùng bấm đồng ý trong cửa sổ của exe). */
export function connectorPair(): Promise<{ baseUrl: string; apiKey: string }> {
  return fetchJson(CONNECTOR + '/ts/pair', { method: 'POST' }, 120_000);
}

export interface LocalProxy {
  name: string;
  baseUrl: string;
  /** true = máy chủ có ở đó nhưng đòi khoá. */
  needsKey: boolean;
  models: string[];
}

/** Dò các proxy AI quen thuộc đang chạy sẵn trên máy (CLIProxyAPI, codex-lb). */
export async function probeLocal(): Promise<LocalProxy[]> {
  const targets = [
    { name: 'CLIProxyAPI', baseUrl: 'http://127.0.0.1:8317/v1' },
    { name: 'codex-lb', baseUrl: 'http://127.0.0.1:2455/v1' },
  ];
  const out: LocalProxy[] = [];
  await Promise.all(
    targets.map(async (t) => {
      try {
        const res = await fetch(t.baseUrl + '/models', { signal: AbortSignal.timeout(1500) });
        if (res.status === 401 || res.status === 403) return void out.push({ ...t, needsKey: true, models: [] });
        if (!res.ok) return;
        const json = (await res.json().catch(() => null)) as { data?: Array<{ id: string }> } | null;
        out.push({ ...t, needsKey: false, models: (json?.data ?? []).map((m) => m.id) });
      } catch {}
    }),
  );
  return out;
}

/** Chọn model mặc định hợp lý trong danh sách máy chủ trả về. */
export function pickModel(models: string[]): string {
  const prefer = [/^gpt-5(?!.*(mini|nano))/i, /claude.*sonnet/i, /gemini.*pro/i, /^gpt-/i, /claude/i, /gemini/i];
  for (const re of prefer) {
    const hit = models.filter((m) => re.test(m)).sort().pop();
    if (hit) return hit;
  }
  return models[0] ?? '';
}
