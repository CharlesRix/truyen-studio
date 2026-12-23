// Gọi lõi xử lý chạy trong Web Worker (cùng "đường dẫn" như API của server trước đây).
import type { ExportFile } from '../backend/export';
import type { ProjectInfo, StorageUsage } from '../backend/vault';
import type { ReplaceSpec } from '../core/edit/replace';
import type { Tok } from '../core/engine/translate';
import type { Lang } from '../core/lang/lang';
import type { MergeMode, MergeStat, TableKind } from '../core/tables/tables';
import type {
  AddressRule,
  AiSettings,
  Chapter,
  ChapterMeta,
  Character,
  GlossaryEntry,
  Issue,
  LayerDef,
  ProjectFile,
  ProjectSettings,
  Proposal,
  QuoteAttr,
  Segment,
} from '../core/types';
import { rpc } from '../web/client';

export type { ExportFile, ProjectInfo };

export interface Conv {
  vp: Tok[];
  hv: Tok[];
}
export interface HistoryEntry {
  id: string;
  label: string;
  time: number;
  chapters: number[];
  count: number;
}
export interface ProjectPayload {
  /** Id của truyện trong kho lưu trữ. */
  dir: string;
  project: ProjectFile;
  chars: Character[];
  address: AddressRule[];
  /** Sổ tay của riêng truyện này. */
  glossary: GlossaryEntry[];
  /** Sổ tay dùng chung cho mọi truyện. */
  notebook: GlossaryEntry[];
  history: HistoryEntry[];
  names: Array<[string, string]>;
  vp: Array<[string, string]>;
}
export interface DictFileInfo {
  name: string;
  role: string;
  label: string;
  size: number;
  user: boolean;
  off: boolean;
  /** Dùng cho truyện viết bằng các ngôn ngữ này. */
  langs: Lang[];
  loaded: boolean;
}
export interface AppState {
  dictReady: boolean;
  dictError: string;
  /** Ngôn ngữ của bộ từ điển đang dùng. */
  lang: Lang;
  dict: { names: number; vp: number; pronouns: number; hv: number; rules: number; projNames: number; projVp: number; extras: Array<{ name: string; size: number }> };
  dictFiles: DictFileInfo[];
  open: boolean;
  openId: string | null;
  projects: ProjectInfo[];
  ai: AiSettings;
  presets: Array<{ name: string; baseUrl: string }>;
  storage: StorageUsage | null;
}
/** File gửi sang lõi: tên (kèm thư mục nếu có) và nội dung. */
export interface Upload {
  name: string;
  data: Blob | Uint8Array;
}
export interface LookupEntry {
  dict: string;
  key: string;
  value: string;
}
export type NoteScope = 'project' | 'global';
export type ScopedNote = GlossaryEntry & { scope: NoteScope };
export type ProposalRow = Proposal & { raw: string };
export interface SearchHit {
  ch: number;
  seg: number;
  layer: string;
  s: number;
  e: number;
  snippet: string;
  off: number;
}
export interface Occurrence {
  ch: number;
  title: string;
  count: number;
  seg: number;
  snippet: string;
}
export interface SheetPreview {
  index: number;
  name: string;
  kind: TableKind;
  header: boolean;
  cols: Record<string, number>;
  width: number;
  first: string[];
  sample: string[][];
  total: number;
  fixed: boolean;
}
export interface TablesPreview {
  token: string;
  kinds: Record<TableKind, string>;
  fields: Record<TableKind, Array<{ key: string; label: string; required: boolean }>>;
  sheets: SheetPreview[];
}
export interface TablePick {
  sheet: number;
  kind: TableKind;
  header: boolean;
  cols: Record<string, number>;
}
export interface TableResult {
  sheet: number;
  kind: TableKind;
  stat: MergeStat;
  warnings: string[];
}
type ImportResult = { chapters: number[]; notes: string[]; project: ProjectFile; history?: HistoryEntry[] };

const get = <T,>(url: string) => rpc<T>('GET', url);
const post = <T,>(url: string, body: unknown = {}) => rpc<T>('POST', url, body);
const put = <T,>(url: string, body: unknown) => rpc<T>('PUT', url, body);
const qs = (o: Record<string, string>) => new URLSearchParams(o).toString();

export const api = {
  state: () => get<AppState>('/api/state'),
  saveSettings: (b: { ai?: Partial<AiSettings> }) => put<{ ok: true }>('/api/settings', b),
  reloadDict: () => post<AppState>('/api/dict/reload'),
  addDicts: (files: Upload[]) => post<{ added: string[]; skipped: string[]; state: AppState }>('/api/dict/add', { files }),
  removeDict: (name: string) => post<AppState>('/api/dict/remove', { name }),
  toggleDict: (name: string, off: boolean) => post<AppState>('/api/dict/toggle', { name, off }),
  persist: () => post<{ persisted: boolean; state: AppState }>('/api/storage/persist'),

  open: (id: string) => post<ProjectPayload>('/api/project/open', { id }),
  create: (name: string) => post<ProjectPayload>('/api/project/create', { name }),
  importProject: (files: Upload[]) => post<ProjectPayload>('/api/project/import', { files }),
  deleteProject: (id: string) => post<AppState>('/api/project/delete', { id }),
  packProject: (id: string) => post<{ file: ExportFile }>('/api/project/pack', { id }),
  close: () => post('/api/project/close'),
  project: () => get<ProjectPayload>('/api/project'),
  saveProjectSettings: (b: { settings?: Partial<ProjectSettings>; name?: string; layers?: LayerDef[] }) =>
    put<{ project: ProjectFile }>('/api/project/settings', b),
  saveChars: (chars: Character[]) => put('/api/chars', { chars }),
  saveAddress: (address: AddressRule[]) => put('/api/address', { address }),
  issues: () => get<{ issues: Issue[] }>('/api/issues'),
  saveIssues: (issues: Issue[]) => put('/api/issues', { issues }),

  chapter: (id: number) => get<{ chapter: Chapter; conv: Conv[]; attrs: QuoteAttr[][] }>(`/api/chapter/${id}`),
  saveSeg: (id: number, i: number, b: { layer?: string; text?: string; st?: 0 | 1 | 2; note?: string; bm?: boolean; q?: QuoteAttr[] }) =>
    put<{ seg: Segment; meta: ChapterMeta }>(`/api/chapter/${id}/seg/${i}`, b),
  renameChapter: (id: number, title: string) => put<{ project: ProjectFile }>(`/api/chapter/${id}/title`, { title }),
  deleteChapters: (ids: number[]) => post<{ project: ProjectFile; deleted: number }>('/api/chapters/delete', { ids }),
  align: (id: number, b: { seg: number; layer: string; op: 'merge' | 'split' | 'realign' }) =>
    post<{ chapter: Chapter; history: HistoryEntry[] }>(`/api/chapter/${id}/align`, b),

  translate: (text: string) => post<{ lang: Lang; error: string; paras: Array<{ raw: string; vp: Tok[]; hv: Tok[] }> }>('/api/translate', { text }),
  lookup: (q: string) => get<{ q: string; lang: Lang; key: string; hv: string; entries: LookupEntry[]; glossary: ScopedNote[] }>('/api/lookup?' + qs({ q })),
  setDict: (dict: 'names' | 'vp', key: string, value: string) =>
    post<{ names: Array<[string, string]>; vp: Array<[string, string]> }>('/api/dict', { dict, key, value }),
  nameCandidates: () => get<{ candidates: Array<{ zh: string; count: number; hv: string }> }>('/api/names/candidates'),

  proposals: (b: { type: 'address' | 'third' | 'replace' | 'fix'; chapters?: number[]; layer?: string; spec?: ReplaceSpec; minConf?: number }) =>
    post<{ proposals: ProposalRow[]; truncated?: boolean }>('/api/proposals', b),
  apply: (proposals: Proposal[], label: string) =>
    post<{ applied: number; failed: number; history: HistoryEntry[]; chapters: number[] }>('/api/apply', { proposals, label }),
  skip: (items: Array<{ ch: number; seg: number; key: string }>) => post('/api/skip', { items }),
  undo: (id?: string) => post<{ entry: HistoryEntry; history: HistoryEntry[]; project: ProjectFile }>('/api/undo', { id }),
  lint: (b: { chapters?: number[]; layer?: string; checks?: Record<string, boolean> }) => post<{ issues: Issue[] }>('/api/lint', b),
  search: (b: { spec: ReplaceSpec; layers: string[]; chapters?: number[] }) => post<{ hits: SearchHit[]; truncated: boolean }>('/api/search', b),

  importRaw: (files: Upload[], mode: 'auto' | 'file', lang?: Lang) => post<ImportResult>('/api/import/raw', { files, mode, lang }),
  importLayer: (files: Upload[], layer: string, chapter?: number) => post<ImportResult>('/api/import/layer', { files, layer, chapter }),
  copyLayer: (b: { from: string; to: string; chapters?: number[]; overwrite?: boolean }) =>
    post<{ copied: number; project: ProjectFile; history: HistoryEntry[] }>('/api/layer/copy', b),

  aiModels: () => get<{ models: string[] }>('/api/ai/models'),
  aiTest: () => post<{ ok: boolean; ms: number; answer: string }>('/api/ai/test'),
  aiLookup: (term: string, context: string, current?: string) =>
    post<{ result: { hanviet?: string; pinyin?: string; meaning?: string; in_context?: string; suggestions?: string[]; note?: string; raw?: string } }>('/api/ai/lookup', { term, context, current }),
  aiAnalyze: (chapter: number) => post<{ paras: number; quotes: number; refs: number }>('/api/ai/analyze', { chapter }),

  export: (b: { format: string; chapters?: number[]; layers: string[]; mode: 'parallel' | 'clean'; glossary: boolean; fileName?: string }) =>
    post<{ file: ExportFile }>('/api/export', b),

  saveNote: (scope: NoteScope, entry: GlossaryEntry, from?: NoteScope) =>
    post<{ entry: GlossaryEntry; glossary: GlossaryEntry[]; notebook: GlossaryEntry[] }>('/api/notebook/save', { scope, entry, from }),
  removeNotes: (scope: NoteScope, ids: string[]) => post<{ glossary: GlossaryEntry[]; notebook: GlossaryEntry[] }>('/api/notebook/remove', { scope, ids }),
  occurrences: (terms: string[], layer?: string) => post<{ total: number; chapters: Occurrence[] }>('/api/notebook/occurrences', { terms, layer }),
  exportNotes: (scope: NoteScope | 'all', format: 'xlsx' | 'csv' | 'json' | 'md' | 'qt') => post<{ file: ExportFile; count: number }>('/api/notebook/export', { scope, format }),

  parseTables: (b: { file?: Upload; text?: string }) => post<TablesPreview>('/api/tables/parse', b),
  applyTables: (b: { token: string; picks: TablePick[]; mode: MergeMode; noteScope?: NoteScope; charNames?: boolean; dry?: boolean }) =>
    post<{ results: TableResult[]; payload?: ProjectPayload | null; notebook?: GlossaryEntry[] }>('/api/tables/apply', b),
  exportTables: (what: 'all' | 'names' | 'vp' | 'chars' | 'address', format: 'xlsx' | 'csv') => post<{ file: ExportFile }>('/api/tables/export', { what, format }),
};
