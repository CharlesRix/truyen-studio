// Đọc/ghi một truyện trong két (Vault). Cấu trúc đường dẫn giống hệt thư mục .qtp cũ.
import { parseDict, serializeDict } from '../core/dict/dictset';
import { chapterStats } from '../core/project/groups';
import { pad } from '../core/text';
import {
  DEFAULT_PROJECT_SETTINGS,
  type AddressRule,
  type Chapter,
  type ChapterMeta,
  type Character,
  type GlossaryEntry,
  type Issue,
  type LayerDef,
  type ProjectFile,
} from '../core/types';
import type { Vault } from './vault';

export interface HistoryEntry {
  id: string;
  label: string;
  time: number;
  chapters: number[];
  count: number;
}

async function readJson<T>(vault: Vault, file: string, fallback: T): Promise<T> {
  try {
    const text = await vault.read(file);
    return text === undefined ? fallback : (JSON.parse(text) as T);
  } catch {
    return fallback;
  }
}

export const DEFAULT_LAYERS: LayerDef[] = [
  { id: 'raw', name: 'Trung', kind: 'raw' },
  { id: 'hv', name: 'Hán Việt', kind: 'hv' },
  { id: 'vp', name: 'VietPhrase một nghĩa', kind: 'vp' },
  { id: 'vpall', name: 'VietPhrase', kind: 'vpall' },
  { id: 'tho', name: 'Dịch thô', kind: 'text', role: 'tho' },
  { id: 'edit', name: 'Hiệu đính', kind: 'text', role: 'edit' },
];

const chapterPath = (id: number) => `chapters/${pad(id)}.json`;

export class ProjectStore {
  project!: ProjectFile;
  chars: Character[] = [];
  address: AddressRule[] = [];
  glossary: GlossaryEntry[] = [];
  issues: Issue[] = [];
  names = new Map<string, string>();
  vp = new Map<string, string>();
  history: HistoryEntry[] = [];
  private cache = new Map<number, Chapter>();

  private constructor(
    public readonly id: string,
    public readonly vault: Vault,
  ) {}

  static async create(id: string, vault: Vault, name: string, layers: LayerDef[] = DEFAULT_LAYERS): Promise<ProjectStore> {
    const s = new ProjectStore(id, vault);
    s.project = { version: 1, name, layers: structuredClone(layers), chapters: [], settings: structuredClone(DEFAULT_PROJECT_SETTINGS) };
    await s.saveProject();
    await Promise.all([s.saveChars(), s.saveAddress(), s.saveGlossary(), s.saveIssues(), s.saveDict()]);
    return s;
  }

  static async open(id: string, vault: Vault): Promise<ProjectStore> {
    const s = new ProjectStore(id, vault);
    const raw = await vault.read('project.json');
    if (raw === undefined) throw new Error('Không tìm thấy dữ liệu của truyện này (thiếu project.json).');
    s.project = JSON.parse(raw) as ProjectFile;
    s.project.settings = { ...structuredClone(DEFAULT_PROJECT_SETTINGS), ...s.project.settings };
    s.chars = await readJson(vault, 'characters.json', []);
    s.address = await readJson(vault, 'address.json', []);
    s.glossary = await readJson(vault, 'glossary.json', []);
    s.issues = await readJson(vault, 'issues.json', []);
    s.history = await readJson(vault, 'history/index.json', []);
    const names = await vault.read('dict/Names.txt');
    if (names) s.names = parseDict(names);
    const vp = await vault.read('dict/VietPhrase.txt');
    if (vp) s.vp = parseDict(vp);
    return s;
  }

  textLayers(): string[] {
    return this.project.layers.filter((l) => l.kind === 'text').map((l) => l.id);
  }

  async loadChapter(id: number): Promise<Chapter> {
    const hit = this.cache.get(id);
    if (hit) {
      // Đưa về cuối hàng để chương hay dùng không bị đẩy khỏi bộ đệm.
      this.cache.delete(id);
      this.cache.set(id, hit);
      return hit;
    }
    const text = await this.vault.read(chapterPath(id));
    if (text === undefined) throw new Error(`Không có chương ${id}.`);
    const ch = JSON.parse(text) as Chapter;
    this.remember(ch);
    return ch;
  }

  private remember(ch: Chapter) {
    this.cache.delete(ch.id);
    this.cache.set(ch.id, ch);
    // Truyện dài hàng nghìn chương: chỉ giữ một số chương gần nhất trong bộ nhớ.
    while (this.cache.size > 80) this.cache.delete(this.cache.keys().next().value!);
  }

  private metaOf(ch: Chapter): ChapterMeta {
    const st = chapterStats(ch, this.textLayers());
    return { id: ch.id, title: ch.title, n: ch.segs.length, filled: st.filled, done: st.done };
  }

  /** Lưu chương và cập nhật thống kê trong project.json (gọi saveProject sau khi lưu hàng loạt). */
  async saveChapter(ch: Chapter, saveMeta = true): Promise<void> {
    this.remember(ch);
    await this.vault.write(chapterPath(ch.id), JSON.stringify(ch));
    const meta = this.metaOf(ch);
    const i = this.project.chapters.findIndex((c) => c.id === ch.id);
    if (i >= 0) this.project.chapters[i] = meta;
    else {
      this.project.chapters.push(meta);
      this.project.chapters.sort((a, b) => a.id - b.id);
    }
    if (saveMeta) await this.saveProject();
  }

  async deleteChapters(ids: number[]): Promise<void> {
    for (const id of ids) {
      this.cache.delete(id);
      await this.vault.remove(chapterPath(id));
    }
    const gone = new Set(ids);
    this.project.chapters = this.project.chapters.filter((c) => !gone.has(c.id));
    await this.saveProject();
  }

  saveProject() {
    return this.vault.write('project.json', JSON.stringify(this.project));
  }
  saveChars() {
    return this.vault.write('characters.json', JSON.stringify(this.chars, null, 1));
  }
  saveAddress() {
    return this.vault.write('address.json', JSON.stringify(this.address, null, 1));
  }
  saveGlossary() {
    return this.vault.write('glossary.json', JSON.stringify(this.glossary, null, 1));
  }
  saveIssues() {
    return this.vault.write('issues.json', JSON.stringify(this.issues, null, 1));
  }
  async saveDict() {
    await this.vault.write('dict/Names.txt', serializeDict(this.names));
    await this.vault.write('dict/VietPhrase.txt', serializeDict(this.vp));
  }

  private async dropSnapshot(id: string) {
    for (const p of await this.vault.list(`history/${id}/`)) await this.vault.remove(p);
  }

  /** Lưu bản chụp các chương trước một thao tác hàng loạt. */
  async snapshot(label: string, chapterIds: number[], count: number): Promise<HistoryEntry> {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    for (const cid of chapterIds) {
      const ch = await this.loadChapter(cid);
      await this.vault.write(`history/${id}/${pad(cid)}.json`, JSON.stringify(ch));
    }
    const entry: HistoryEntry = { id, label, time: Date.now(), chapters: chapterIds, count };
    this.history.push(entry);
    // Giữ tối đa 40 bản chụp.
    while (this.history.length > 40) await this.dropSnapshot(this.history.shift()!.id);
    await this.saveHistory();
    return entry;
  }

  private saveHistory() {
    return this.vault.write('history/index.json', JSON.stringify(this.history, null, 1));
  }

  /** Khôi phục bản chụp gần nhất (hoặc theo id); trả về mục đã khôi phục. */
  async undo(id?: string): Promise<HistoryEntry | null> {
    const idx = id ? this.history.findIndex((h) => h.id === id) : this.history.length - 1;
    if (idx < 0) return null;
    const entry = this.history[idx];
    for (const p of await this.vault.list(`history/${entry.id}/`)) {
      const text = await this.vault.read(p);
      if (text) await this.saveChapter(JSON.parse(text) as Chapter, false);
    }
    await this.saveProject();
    // Bỏ bản chụp này và các bản sau nó (chúng dựa trên trạng thái đã bị thay).
    const removed = this.history.splice(idx);
    for (const h of removed) await this.dropSnapshot(h.id);
    await this.saveHistory();
    return entry;
  }

  clearCache() {
    this.cache.clear();
  }
}
