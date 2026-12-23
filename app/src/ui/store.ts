// Trạng thái giao diện.
import { create } from 'zustand';
import type { ProgressInfo } from '../backend/service';
import type { Lang } from '../core/lang/lang';
import type { Chapter, GlossaryEntry, QuoteAttr, Segment } from '../core/types';
import { api, type AppState, type Conv, type HistoryEntry, type NoteScope, type ProjectPayload } from './api';

export type DialogName = null | 'welcome' | 'import' | 'export' | 'settings' | 'tables' | 'guide';
/** Không gian làm việc: mỗi cái là một bố cục khung riêng, tự nhớ theo từng truyện. */
export type WorkspaceId = 'dich' | 'doichieu' | 'soat' | 'tuvung';
export type SettingsTab = 'ai' | 'dict' | 'project' | 'storage';
/** Mục sổ tay đang soạn (mở hộp thoại sửa). from = phạm vi hiện tại của mục, nếu là mục đã có. */
export interface NoteDraft {
  entry: GlossaryEntry;
  scope: NoteScope;
  from?: NoteScope;
}

export interface Highlight {
  seg: number;
  s: number;
  e: number;
}
export interface LookupQuery {
  text: string;
  context: string;
  seg: number;
  n: number;
}
export interface Toast {
  id: number;
  kind: 'ok' | 'err' | 'info';
  text: string;
}

interface State {
  app: AppState | null;
  proj: ProjectPayload | null;
  chapterId: number | null;
  chapter: Chapter | null;
  conv: Conv[];
  attrs: QuoteAttr[][];
  loading: boolean;
  seg: number;
  /** Nguồn đổi đoạn đang chọn (id pane) — pane khác cuộn theo. */
  segSrc: string;
  hl: Highlight | null;
  lookup: LookupQuery | null;
  toasts: Toast[];
  theme: 'light' | 'dark';
  fontSize: number;
  showSpeakers: boolean;
  dialog: DialogName;
  workspace: WorkspaceId;
  /** Cột danh sách chương bên trái đang mở. */
  sidebar: boolean;
  /** Bảng lệnh Ctrl+K đang mở. */
  palette: boolean;
  settingsTab: SettingsTab;
  progress: ProgressInfo | null;
  note: NoteDraft | null;
  /** Loại bảng gợi ý khi mở hộp thoại nhập bảng. */
  tablesHint: 'names' | 'chars' | 'notes' | null;
  /** Mục đang mở trong ngăn Hướng dẫn. */
  guideTopic: string | null;
  /** Tính năng và bước đang được dẫn. */
  coach: { id: string; step: number } | null;

  refreshApp(): Promise<void>;
  setProject(p: ProjectPayload | null): void;
  patchProject(p: Partial<ProjectPayload>): void;
  reloadProject(): Promise<void>;
  openChapter(id: number, seg?: number): Promise<void>;
  reloadChapter(): Promise<void>;
  setSeg(seg: number, src: string): void;
  setHl(hl: Highlight | null): void;
  setLookup(text: string, context: string, seg: number): void;
  updateSeg(i: number, seg: Segment): void;
  setHistory(h: HistoryEntry[]): void;
  toast(kind: Toast['kind'], text: string): void;
  dismiss(id: number): void;
  setTheme(t: 'light' | 'dark'): void;
  setFontSize(n: number): void;
  setShowSpeakers(v: boolean): void;
  setDialog(d: DialogName, tab?: SettingsTab): void;
  setWorkspace(w: WorkspaceId): void;
  setSidebar(v: boolean): void;
  setPalette(v: boolean): void;
  setProgress(p: ProgressInfo | null): void;
  editNote(n: NoteDraft | null): void;
  openTables(hint: State['tablesHint']): void;
  openGuide(topic?: string | null): void;
  setCoach(c: State['coach']): void;
}

function ls<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
}
function lsSet(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

let toastSeq = 1;
let lookupSeq = 1;
let chapterReq = 0;

export const useStore = create<State>((set, get) => ({
  app: null,
  proj: null,
  chapterId: null,
  chapter: null,
  conv: [],
  attrs: [],
  loading: false,
  seg: 0,
  segSrc: '',
  hl: null,
  lookup: null,
  toasts: [],
  theme: ls<'light' | 'dark'>('ts.theme', typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'),
  fontSize: ls('ts.font', 16),
  showSpeakers: ls('ts.speakers', true),
  dialog: null,
  workspace: ls<WorkspaceId>('ts.workspace', 'dich'),
  sidebar: ls('ts.sidebar', true),
  palette: false,
  settingsTab: 'ai',
  progress: null,
  note: null,
  tablesHint: null,
  guideTopic: null,
  coach: null,

  async refreshApp() {
    set({ app: await api.state() });
  },
  setProject(p) {
    set({ proj: p, chapterId: null, chapter: null, conv: [], attrs: [], seg: 0, hl: null });
    if (p) lsSet('ts.lastProject', p.dir);
  },
  patchProject(p) {
    const cur = get().proj;
    if (cur) set({ proj: { ...cur, ...p } });
  },
  async reloadProject() {
    const p = await api.project();
    set({ proj: p });
  },
  async openChapter(id, seg = 0) {
    const req = ++chapterReq;
    set({ loading: true });
    try {
      const r = await api.chapter(id);
      if (req !== chapterReq) return;
      set({ chapterId: id, chapter: r.chapter, conv: r.conv, attrs: r.attrs, seg, segSrc: 'nav:' + Date.now(), hl: null, loading: false });
      lsSet('ts.last.' + (get().proj?.dir ?? ''), id);
    } catch (e) {
      set({ loading: false });
      get().toast('err', (e as Error).message);
    }
  },
  async reloadChapter() {
    const id = get().chapterId;
    if (id === null) return;
    const r = await api.chapter(id);
    if (get().chapterId === id) set({ chapter: r.chapter, conv: r.conv, attrs: r.attrs });
  },
  setSeg(seg, src) {
    if (get().seg !== seg || get().segSrc !== src) set({ seg, segSrc: src });
  },
  setHl(hl) {
    set({ hl });
  },
  setLookup(text, context, seg) {
    set({ lookup: { text, context, seg, n: lookupSeq++ } });
  },
  updateSeg(i, seg) {
    const ch = get().chapter;
    if (!ch) return;
    const segs = ch.segs.slice();
    segs[i] = seg;
    set({ chapter: { ...ch, segs } });
  },
  setHistory(h) {
    get().patchProject({ history: h });
  },
  toast(kind, text) {
    const id = toastSeq++;
    set({ toasts: [...get().toasts, { id, kind, text }] });
    setTimeout(() => get().dismiss(id), kind === 'err' ? 9000 : 4500);
  },
  dismiss(id) {
    set({ toasts: get().toasts.filter((t) => t.id !== id) });
  },
  setTheme(t) {
    lsSet('ts.theme', t);
    set({ theme: t });
  },
  setFontSize(n) {
    const v = Math.max(12, Math.min(26, n));
    lsSet('ts.font', v);
    set({ fontSize: v });
  },
  setShowSpeakers(v) {
    lsSet('ts.speakers', v);
    set({ showSpeakers: v });
  },
  setDialog(d, tab) {
    set(tab ? { dialog: d, settingsTab: tab } : { dialog: d });
  },
  setWorkspace(w) {
    lsSet('ts.workspace', w);
    set({ workspace: w });
  },
  setSidebar(v) {
    lsSet('ts.sidebar', v);
    set({ sidebar: v });
  },
  setPalette(v) {
    set({ palette: v });
  },
  setProgress(p) {
    const cur = get().progress;
    if (!p && !cur) return;
    if (p && cur && p.label === cur.label && p.total === cur.total && Math.floor((100 * p.done) / (p.total || 1)) === Math.floor((100 * cur.done) / (cur.total || 1))) return;
    set({ progress: p });
  },
  editNote(n) {
    set({ note: n });
  },
  openTables(hint) {
    set({ dialog: 'tables', tablesHint: hint });
  },
  openGuide(topic = null) {
    set({ dialog: 'guide', guideTopic: topic, coach: null });
  },
  setCoach(c) {
    set({ coach: c });
  },
}));

/** Ngôn ngữ gốc của truyện đang mở. */
export const useLang = (): Lang => useStore((s) => s.proj?.project.settings.lang ?? 'zh');

export function lastProject(): string | null {
  return ls<string | null>('ts.lastProject', null);
}

export function lastNoteScope(): NoteScope {
  return ls<NoteScope>('ts.noteScope', 'project');
}
export function rememberNoteScope(s: NoteScope) {
  lsSet('ts.noteScope', s);
}

export function lastChapter(dir: string): number | null {
  return ls<number | null>('ts.last.' + dir, null);
}

/** Các lớp đang hiện trong khung Dòng dịch (null = theo mặc định). */
export function flowLayers(dir: string): string[] | null {
  return ls<string[] | null>('ts.flow.' + dir, null);
}
export function rememberFlowLayers(dir: string, ids: string[]) {
  lsSet('ts.flow.' + dir, ids);
}

/** Bọc lời gọi API: báo lỗi bằng toast. */
export async function run<T>(fn: () => Promise<T>, ok?: string | ((r: T) => string)): Promise<T | undefined> {
  try {
    const r = await fn();
    if (ok) useStore.getState().toast('ok', typeof ok === 'string' ? ok : ok(r));
    return r;
  } catch (e) {
    useStore.getState().toast('err', (e as Error).message);
    return undefined;
  }
}

// ----- Đồng bộ cuộn giữa các pane (không qua React để khỏi render lại) -----
type SyncFn = (seg: number, frac: number, src: string) => void;
const syncSubs = new Set<SyncFn>();
export const scrollBus = {
  active: '',
  sub(fn: SyncFn) {
    syncSubs.add(fn);
    return () => {
      syncSubs.delete(fn);
    };
  },
  emit(seg: number, frac: number, src: string) {
    for (const fn of syncSubs) fn(seg, frac, src);
  },
};
