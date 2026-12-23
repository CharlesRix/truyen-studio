// Lớp lưu trữ trừu tượng: mỗi truyện là một "két" các file văn bản theo đường dẫn
// (project.json, chapters/0001.json…). Cùng một mã chạy được trên IndexedDB (web),
// thư mục trên đĩa (script Node) và bộ nhớ (test).

export interface Vault {
  read(path: string): Promise<string | undefined>;
  write(path: string, text: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** Liệt kê mọi đường dẫn bắt đầu bằng prefix. */
  list(prefix?: string): Promise<string[]>;
}

export interface ProjectInfo {
  id: string;
  name: string;
  chapters: number;
  updated: number;
}

export interface StorageUsage {
  used: number;
  quota: number;
  persisted: boolean;
}

export interface DictFile {
  name: string;
  text: string;
}

/** Môi trường chứa: danh sách truyện, dữ liệu dùng chung, bộ từ điển gốc. */
export interface Host {
  projects(): Promise<ProjectInfo[]>;
  putProject(info: ProjectInfo): Promise<void>;
  dropProject(id: string): Promise<void>;
  vault(id: string): Vault;
  getGlobal(key: string): Promise<string | undefined>;
  setGlobal(key: string, text: string | undefined): Promise<void>;
  listGlobal(prefix: string): Promise<string[]>;
  baseDicts(progress?: (label: string, done: number, total: number) => void): Promise<DictFile[]>;
  usage?(): Promise<StorageUsage>;
  persist?(): Promise<boolean>;
}

export class MemVault implements Vault {
  map = new Map<string, string>();
  async read(path: string) {
    return this.map.get(path);
  }
  async write(path: string, text: string) {
    this.map.set(path, text);
  }
  async remove(path: string) {
    this.map.delete(path);
  }
  async list(prefix = '') {
    return [...this.map.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
}

export class MemHost implements Host {
  private infos = new Map<string, ProjectInfo>();
  private vaults = new Map<string, MemVault>();
  private global = new Map<string, string>();
  constructor(private dicts: DictFile[] = []) {}
  async projects() {
    return [...this.infos.values()].sort((a, b) => b.updated - a.updated);
  }
  async putProject(info: ProjectInfo) {
    this.infos.set(info.id, info);
  }
  async dropProject(id: string) {
    this.infos.delete(id);
    this.vaults.delete(id);
  }
  vault(id: string) {
    let v = this.vaults.get(id);
    if (!v) this.vaults.set(id, (v = new MemVault()));
    return v;
  }
  async getGlobal(key: string) {
    return this.global.get(key);
  }
  async setGlobal(key: string, text: string | undefined) {
    if (text === undefined) this.global.delete(key);
    else this.global.set(key, text);
  }
  async listGlobal(prefix: string) {
    return [...this.global.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
  async baseDicts() {
    return this.dicts;
  }
}

export function newId(prefix = ''): string {
  return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}
