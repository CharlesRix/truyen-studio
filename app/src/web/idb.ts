// Lưu trữ trong trình duyệt bằng IndexedDB: mỗi file của truyện là một bản ghi [id truyện, đường dẫn].
// Chương được đọc/ghi riêng lẻ nên truyện hàng nghìn chương vẫn mở nhanh.
import type { DictFile, Host, ProjectInfo, StorageUsage, Vault } from '../backend/vault';
import { decodeText } from '../core/import/decode';

const DB_NAME = 'truyen-studio';
const FILES = 'files';
const PROJECTS = 'projects';
const GLOBAL = 'global';

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error('Lỗi IndexedDB'));
  });
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains(FILES)) db.createObjectStore(FILES);
      if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(GLOBAL)) db.createObjectStore(GLOBAL);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(new Error('Trình duyệt không cho dùng bộ nhớ IndexedDB (chế độ ẩn danh hoặc đã chặn lưu trữ?).'));
    r.onblocked = () => reject(new Error('Cơ sở dữ liệu đang bị tab khác giữ — hãy đóng các tab Truyện Studio cũ.'));
  });
}

function friendly(e: unknown): Error {
  const err = e as DOMException;
  if (err?.name === 'QuotaExceededError') return new Error('Hết dung lượng lưu trữ của trình duyệt — hãy xuất gói .qtpkg để sao lưu rồi xoá bớt truyện cũ.');
  return err instanceof Error ? err : new Error(String(e));
}

class IdbVault implements Vault {
  constructor(
    private db: Promise<IDBDatabase>,
    private pid: string,
  ) {}
  private async store(mode: IDBTransactionMode) {
    return (await this.db).transaction(FILES, mode).objectStore(FILES);
  }
  async read(path: string) {
    return (await req((await this.store('readonly')).get([this.pid, path]))) as string | undefined;
  }
  async write(path: string, text: string) {
    try {
      await req((await this.store('readwrite')).put(text, [this.pid, path]));
    } catch (e) {
      throw friendly(e);
    }
  }
  async remove(path: string) {
    await req((await this.store('readwrite')).delete([this.pid, path]));
  }
  async list(prefix = '') {
    const range = IDBKeyRange.bound([this.pid, prefix], [this.pid, prefix + '￿']);
    const keys = (await req((await this.store('readonly')).getAllKeys(range))) as Array<[string, string]>;
    return keys.map((k) => k[1]);
  }
}

async function gunzipIfNeeded(buf: ArrayBuffer): Promise<Uint8Array> {
  const u8 = new Uint8Array(buf);
  // Một số máy chủ tự giải nén file .gz khi gửi; kiểm tra chữ ký để biết còn nén hay không.
  if (u8[0] !== 0x1f || u8[1] !== 0x8b) return u8;
  const stream = new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

interface DictIndex {
  version: string;
  files: Array<{ name: string; file: string; size: number }>;
}

export class IdbHost implements Host {
  private db = openDb();
  private vaults = new Map<string, IdbVault>();

  /** baseUrl: địa chỉ thư mục chứa app (kết thúc bằng /), nơi có thư mục dicts/. */
  constructor(private baseUrl: string) {}

  private async os(name: string, mode: IDBTransactionMode) {
    return (await this.db).transaction(name, mode).objectStore(name);
  }

  async projects() {
    const list = (await req((await this.os(PROJECTS, 'readonly')).getAll())) as ProjectInfo[];
    return list.sort((a, b) => b.updated - a.updated);
  }
  async putProject(info: ProjectInfo) {
    await req((await this.os(PROJECTS, 'readwrite')).put(info));
  }
  async dropProject(id: string) {
    await req((await this.os(FILES, 'readwrite')).delete(IDBKeyRange.bound([id, ''], [id, '￿'])));
    await req((await this.os(PROJECTS, 'readwrite')).delete(id));
    this.vaults.delete(id);
  }
  vault(id: string) {
    let v = this.vaults.get(id);
    if (!v) this.vaults.set(id, (v = new IdbVault(this.db, id)));
    return v;
  }
  async getGlobal(key: string) {
    return (await req((await this.os(GLOBAL, 'readonly')).get(key))) as string | undefined;
  }
  async setGlobal(key: string, text: string | undefined) {
    const os = await this.os(GLOBAL, 'readwrite');
    try {
      if (text === undefined) await req(os.delete(key));
      else await req(os.put(text, key));
    } catch (e) {
      throw friendly(e);
    }
  }
  async listGlobal(prefix: string) {
    const keys = await req((await this.os(GLOBAL, 'readonly')).getAllKeys(IDBKeyRange.bound(prefix, prefix + '￿')));
    return keys.map(String);
  }

  /** Tải bộ từ điển gốc đi kèm app; lần sau lấy từ bộ đệm của trình duyệt nên dùng được cả khi mất mạng. */
  async baseDicts(progress?: (label: string, done: number, total: number) => void, want: (name: string) => boolean = () => true): Promise<DictFile[]> {
    const dir = this.baseUrl + 'dicts/';
    let cache: Cache | null = null;
    try {
      cache = typeof caches !== 'undefined' ? await caches.open('ts-dicts') : null;
    } catch {}
    const cachedFetch = async (url: string, fresh: boolean): Promise<Response | null> => {
      if (!fresh) {
        const hit = await cache?.match(url).catch(() => undefined);
        if (hit) return hit;
      }
      try {
        const res = await fetch(url, fresh ? { cache: 'no-cache' } : undefined);
        if (!res.ok) return fresh ? ((await cache?.match(url).catch(() => undefined)) ?? null) : null;
        await cache?.put(url, res.clone()).catch(() => {});
        return res;
      } catch {
        return (await cache?.match(url).catch(() => undefined)) ?? null;
      }
    };
    const idxRes = await cachedFetch(dir + 'index.json', true);
    if (!idxRes) return [];
    let index: DictIndex;
    try {
      index = (await idxRes.json()) as DictIndex;
    } catch {
      return [];
    }
    const total = index.files.reduce((a, f) => a + (want(f.name) ? f.size : 0), 0) || 1;
    let done = 0;
    const out: DictFile[] = [];
    const wanted = new Set<string>([dir + 'index.json']);
    for (const f of index.files) {
      const url = `${dir}${f.file}?v=${index.version}`;
      wanted.add(url);
      if (!want(f.name)) {
        out.push({ name: f.name, text: '', size: f.size, skipped: true });
        continue;
      }
      progress?.(`Đang tải từ điển ${f.name}`, done, total);
      const res = await cachedFetch(url, false);
      done += f.size;
      if (!res) continue;
      out.push({ name: f.name, text: decodeText(await gunzipIfNeeded(await res.arrayBuffer())).text });
    }
    // Dọn các bản từ điển cũ khỏi bộ đệm.
    try {
      for (const k of (await cache?.keys()) ?? []) if (!wanted.has(k.url)) await cache!.delete(k);
    } catch {}
    progress?.('Đang dựng chỉ mục từ điển', total, total);
    return out;
  }

  async usage(): Promise<StorageUsage> {
    const est = await navigator.storage?.estimate?.();
    const persisted = (await navigator.storage?.persisted?.()) ?? false;
    return { used: est?.usage ?? 0, quota: est?.quota ?? 0, persisted };
  }
  async persist() {
    return (await navigator.storage?.persist?.()) ?? false;
  }
}
