import { DockviewReact, type DockviewApi, type DockviewReadyEvent, type DockviewTheme, type IDockviewHeaderActionsProps, type IDockviewPanelHeaderProps } from 'dockview-react';
import { BookA, CircleQuestionMark, ClipboardCheck, FileText, ListTree, Maximize2, Minimize2, NotebookPen, Rows3, Search, SquareArrowOutUpRight, TriangleAlert, Users, X, Zap, type LucideIcon } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { onProgress } from '../web/client';
import { api } from './api';
import { enterProject, ExportDialog, ImportDialog } from './dialogs';
import { Coach } from './guide/Coach';
import { FEATURES, featureOfPane, type Act } from './guide/features';
import { GuideDialog } from './guide/Guide';
import { openSample } from './guide/sample';
import { Notebook, NoteDialog } from './notes';
import { SettingsDialog } from './settings';
import { TablesDialog } from './tables';
import { ChapterList } from './panels/ChapterList';
import { Characters } from './panels/Characters';
import { Dictionary } from './panels/Dictionary';
import { Flow } from './panels/Flow';
import { Issues } from './panels/Issues';
import { Lookup } from './panels/Lookup';
import { Quick } from './panels/Quick';
import { Review } from './panels/Review';
import { TextPane } from './panels/TextPane';
import { BottomBar } from './shell/BottomBar';
import { Library } from './shell/Library';
import { Mark } from './shell/Mark';
import { Palette, type Command } from './shell/Palette';
import { Rail } from './shell/Rail';
import { TopBar } from './shell/TopBar';
import { buildLayout, loadLayout, saveLayout, TOOLS, WORKSPACES } from './shell/workspaces';
import { lastProject, run, useLang, useStore, type WorkspaceId } from './store';

const components = {
  flow: Flow,
  text: TextPane,
  chapters: ChapterList,
  lookup: Lookup,
  chars: Characters,
  dict: Dictionary,
  notes: Notebook,
  review: Review,
  issues: Issues,
  quick: Quick,
};

const ICONS: Record<string, LucideIcon> = { flow: Rows3, text: FileText, chapters: ListTree, lookup: Search, chars: Users, dict: BookA, notes: NotebookPen, review: ClipboardCheck, issues: TriangleAlert, quick: Zap };
const DOCK_THEME: DockviewTheme = { name: 'studio', className: 'dockview-theme-studio', gap: 10, dndPanelOverlay: 'group', dndTabIndicator: 'line', tabGroupIndicator: 'none' };

function Tab(props: IDockviewPanelHeaderProps) {
  const Icon = ICONS[props.api.component] ?? FileText;
  return (
    <div className="tab">
      <Icon size={14} />
      <span>{props.api.title}</span>
      <button className="tab-x" title="Đóng khung" aria-label={`Đóng ${props.api.title}`} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), props.api.close())}><X size={12} /></button>
    </div>
  );
}

function HeaderActions(props: IDockviewHeaderActionsProps) {
  const [max, setMax] = useState(false);
  return (
    <div className="hdr-actions">
      <button title="Hướng dẫn khung này" aria-label="Hướng dẫn khung này" onClick={() => useStore.getState().openGuide(featureOfPane(props.group.activePanel?.api.component)?.id)}>
        <CircleQuestionMark size={14} />
      </button>
      <button
        title={max ? 'Thu về' : 'Phóng to nhóm này'}
        aria-label={max ? 'Thu về' : 'Phóng to nhóm này'}
        onClick={() => {
          if (props.api.isMaximized()) props.api.exitMaximized();
          else props.api.maximize();
          setMax(props.api.isMaximized());
        }}
      >
        {max ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
      </button>
      <button
        title="Tách thành cửa sổ riêng"
        aria-label="Tách thành cửa sổ riêng"
        onClick={() =>
          props.containerApi.addPopoutGroup(props.group, {
            popoutUrl: new URL('popout.html', document.baseURI).href,
            onDidOpen: (e) => {
              e.window.document.documentElement.dataset.theme = useStore.getState().theme;
              e.window.document.documentElement.dataset.src = document.documentElement.dataset.src;
              e.window.document.title = 'Truyện Studio';
            },
          })
        }
      >
        <SquareArrowOutUpRight size={14} />
      </button>
    </div>
  );
}

export function App() {
  const app = useStore((s) => s.app);
  const proj = useStore((s) => s.proj);
  const workspace = useStore((s) => s.workspace);
  const sidebar = useStore((s) => s.sidebar);
  const palette = useStore((s) => s.palette);
  const theme = useStore((s) => s.theme);
  const dialog = useStore((s) => s.dialog);
  const toasts = useStore((s) => s.toasts);
  const progress = useStore((s) => s.progress);
  const note = useStore((s) => s.note);
  const coach = useStore((s) => s.coach);
  const dvRef = useRef<DockviewApi | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // Đang mở lại truyện của lần trước: hiện màn chờ thay vì nháy qua tủ truyện.
  const [booting, setBooting] = useState(() => !!lastProject());
  const st = useStore.getState();
  const inLibrary = dialog === 'welcome' || (!proj && !booting);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  // Phông của bản gốc đổi theo ngôn ngữ của truyện.
  const lang = useLang();
  useEffect(() => {
    document.documentElement.dataset.src = lang;
  }, [lang]);

  // Tiến độ các việc chạy lâu (nạp từ điển, nhập, xuất, quét cả truyện).
  useEffect(() => onProgress((p) => useStore.getState().setProgress(p.total ? p : null)), []);

  // Khởi động: lấy trạng thái, mở lại truyện đang làm dở lần trước (nếu có).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stop = false;
    const poll = async () => {
      try {
        const a = await api.state();
        if (stop) return;
        useStore.setState({ app: a });
        if (!a.dictReady) timer = setTimeout(poll, 700);
      } catch {
        timer = setTimeout(poll, 1500);
      }
    };
    const boot = async () => {
      try {
        const a = await api.state();
        useStore.setState({ app: a });
        if (!a.dictReady) timer = setTimeout(poll, 700);
        const last = lastProject();
        if (last && a.projects.some((p) => p.id === last)) {
          // Lời gọi này chờ từ điển nạp xong rồi mới trả về.
          const p = await api.open(last);
          if (!stop && !useStore.getState().proj) await enterProject(p);
        } else useStore.getState().setDialog('welcome');
      } catch (e) {
        useStore.getState().toast('err', (e as Error).message);
        useStore.getState().setDialog('welcome');
      }
      if (!stop) setBooting(false);
    };
    boot();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, []);

  // Cảnh báo khi cùng một truyện đang mở ở tab khác (hai nơi cùng sửa sẽ ghi đè nhau).
  useEffect(() => {
    if (!proj?.dir || !navigator.locks) return;
    let release: (() => void) | undefined;
    let gone = false;
    void navigator.locks.request('ts-project-' + proj.dir, { ifAvailable: true }, (lock) => {
      if (!lock) {
        useStore.getState().toast('info', 'Truyện này đang mở ở một tab khác — tránh sửa ở cả hai nơi cùng lúc.');
        return;
      }
      if (gone) return;
      return new Promise<void>((resolve) => (release = resolve));
    });
    return () => {
      gone = true;
      release?.();
    };
  }, [proj?.dir]);

  // Dựng lại bố cục khi đổi truyện.
  useEffect(() => {
    const dv = dvRef.current;
    if (dv && proj) loadLayout(dv, useStore.getState().workspace, proj.dir);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proj?.dir]);

  const onReady = (e: DockviewReadyEvent) => {
    dvRef.current = e.api;
    e.api.onDidLayoutChange(() => {
      clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        const s = useStore.getState();
        saveLayout(e.api, s.workspace, s.proj?.dir);
      }, 400);
    });
    const s = useStore.getState();
    if (s.proj) loadLayout(e.api, s.workspace, s.proj.dir);
  };

  /** Đổi không gian: cất bố cục đang có rồi dựng bố cục của không gian mới. */
  const switchWorkspace = (next: WorkspaceId) => {
    const s = useStore.getState();
    const dv = dvRef.current;
    if (s.dialog === 'welcome') s.setDialog(null);
    if (!dv || !s.proj || next === s.workspace) return;
    clearTimeout(saveTimer.current);
    saveLayout(dv, s.workspace, s.proj.dir);
    s.setWorkspace(next);
    loadLayout(dv, next, s.proj.dir);
  };

  const showPanel = (id: string, component: string, title: string, params?: Record<string, unknown>) => {
    const dv = dvRef.current;
    if (!dv) return;
    const existing = dv.getPanel(id);
    if (existing) existing.api.setActive();
    else dv.addPanel({ id, component, title, params });
  };
  /** Đưa màn hình tới đúng chỗ mà hướng dẫn đang nói. */
  const act = (a: Act) => {
    const s = useStore.getState();
    if (a.library) return openLibrary();
    if (a.dialog) return s.setDialog(a.dialog, a.tab);
    s.setDialog(null);
    if (a.ws) switchWorkspace(a.ws);
    // Màn hình hẹp: danh sách chương nằm đè lên khung, phải cất đi mới thấy chỗ đang chỉ.
    if (a.sidebar) s.setSidebar(true);
    else if (innerWidth <= 860) s.setSidebar(false);
    const tool = TOOLS.find(([id]) => id === a.panel);
    if (tool) showPanel(...tool);
  };
  const resetLayout = () => dvRef.current && buildLayout(dvRef.current, useStore.getState().workspace);

  // Phím tắt.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const s = useStore.getState();
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (s.proj) s.setPalette(!s.palette);
      } else if (e.key === 'F1') {
        e.preventDefault();
        s.openGuide();
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-4]$/.test(e.code)) {
        e.preventDefault();
        switchWorkspace(WORKSPACES[Number(e.code.slice(5)) - 1].id);
      } else if (e.altKey && !e.ctrlKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const n = s.chapter?.segs.length ?? 0;
        s.setSeg(Math.max(0, Math.min(n - 1, s.seg + (e.key === 'ArrowDown' ? 1 : -1))), 'nav:' + Date.now());
      } else if (e.altKey && e.ctrlKey && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        const list = s.proj?.project.chapters ?? [];
        const i = list.findIndex((c) => c.id === s.chapterId);
        const c = list[i + (e.key === 'ArrowRight' ? 1 : -1)];
        if (c) s.openChapter(c.id);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  const openLibrary = () => {
    st.refreshApp();
    st.setDialog('welcome');
  };
  const undo = async (id?: string) => {
    const r = await run(() => api.undo(id), (x) => `Đã hoàn tác: ${x.entry.label}`);
    if (r) {
      st.patchProject({ history: r.history, project: r.project });
      await st.reloadChapter();
    }
  };

  const layers = proj?.project.layers;
  const commands = useMemo<Command[]>(() => {
    const s = useStore.getState;
    return [
      ...WORKSPACES.map((w, n) => ({ id: 'ws' + w.id, group: 'Không gian', label: w.label, hint: `Alt+${n + 1}`, run: () => switchWorkspace(w.id) })),
      ...TOOLS.map(([id, comp, title]) => ({ id: 'p' + id, group: 'Khung', label: title, run: () => showPanel(id, comp, title) })),
      ...(layers ?? []).map((l) => ({ id: 'l' + l.id, group: 'Khung', label: l.name, hint: 'lớp văn bản', run: () => showPanel('L:' + l.id, 'text', l.name, { layer: l.id }) })),
      { id: 'import', group: 'Thao tác', label: 'Nhập raw hoặc bản dịch', run: () => s().setDialog('import') },
      { id: 'tables', group: 'Thao tác', label: 'Nhập bảng tên, nhân vật từ Excel', run: () => s().openTables('names') },
      { id: 'export', group: 'Thao tác', label: 'Xuất file', hint: 'Word, Excel, HTML, .qtpkg', run: () => s().setDialog('export') },
      { id: 'undo', group: 'Thao tác', label: 'Hoàn tác thao tác hàng loạt gần nhất', run: () => (s().proj?.history.length ? void undo(s().proj!.history.at(-1)!.id) : s().toast('info', 'Chưa có thao tác hàng loạt nào để hoàn tác.')) },
      { id: 'speakers', group: 'Thao tác', label: 'Ẩn/hiện nhãn người nói', run: () => s().setShowSpeakers(!s().showSpeakers) },
      { id: 'sidebar', group: 'Thao tác', label: 'Ẩn/hiện danh sách chương', run: () => s().setSidebar(!s().sidebar) },
      { id: 'theme', group: 'Thao tác', label: 'Đổi giao diện sáng/tối', run: () => s().setTheme(s().theme === 'dark' ? 'light' : 'dark') },
      { id: 'reset', group: 'Thao tác', label: 'Đặt lại bố cục không gian này', run: resetLayout },
      { id: 'library', group: 'Thao tác', label: 'Mở tủ truyện', run: openLibrary },
      { id: 'ai', group: 'Thao tác', label: 'Kết nối AI', run: () => s().setDialog('settings', 'ai') },
      { id: 'settings', group: 'Thao tác', label: 'Cài đặt', run: () => s().setDialog('settings', 'project') },
      { id: 'guide', group: 'Hướng dẫn', label: 'Mở hướng dẫn', hint: 'F1', run: () => s().openGuide() },
      { id: 'sample', group: 'Hướng dẫn', label: 'Mở truyện mẫu', run: () => void openSample() },
      ...FEATURES.map((f) => ({ id: 'g' + f.id, group: 'Hướng dẫn', label: f.title, hint: 'cách dùng', run: () => s().openGuide(f.id) })),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layers]);

  return (
    <div className="app">
      <Rail inLibrary={inLibrary} onLibrary={openLibrary} onWorkspace={switchWorkspace} />
      <div className="stage">
        {app && !app.dictReady && (
          <div className="banner">
            {progress?.label || 'Đang nạp từ điển…'} {progress?.total ? `${Math.round((100 * progress.done) / progress.total)}%` : ''} — lần đầu cần tải khoảng 15 MB, các lần sau lấy từ bộ nhớ đệm.
          </div>
        )}
        {app?.dictReady && app.dictError && <div className="banner err">{app.dictError}</div>}
        {progress && app?.dictReady && (
          <div className="progress-top" role="status">
            <div className="progress-top-bar" style={{ width: Math.round((100 * progress.done) / progress.total) + '%' }} />
            <span>{progress.label}… {progress.done.toLocaleString('vi')}/{progress.total.toLocaleString('vi')}</span>
          </div>
        )}
        <div className="desk" inert={inLibrary}>
          {proj && <TopBar onPanel={showPanel} onReset={resetLayout} onUndo={undo} />}
          <div className="desk-mid">
            {proj && sidebar && <aside className="side" aria-label="Danh sách chương"><ChapterList /></aside>}
            <main className="dock">
              <DockviewReact components={components} defaultTabComponent={Tab} onReady={onReady} theme={DOCK_THEME} rightHeaderActionsComponent={HeaderActions} />
            </main>
          </div>
          {proj && <BottomBar />}
        </div>
        {!proj && !inLibrary && <div className="boot"><Mark size={56} />Đang mở lại truyện đang làm dở…</div>}
        {inLibrary && <Library />}
      </div>
      {palette && proj && <Palette commands={commands} />}
      {dialog === 'import' && proj && <ImportDialog />}
      {dialog === 'export' && proj && <ExportDialog />}
      {dialog === 'settings' && <SettingsDialog />}
      {dialog === 'tables' && <TablesDialog />}
      {dialog === 'guide' && <GuideDialog />}
      {note && <NoteDialog key={note.entry.id + note.entry.source} />}
      {coach && <Coach key={coach.id} onAct={act} />}
      <div className="toasts" role="status">
        {toasts.slice(-3).map((t) => (
          <div key={t.id} className={`toast ${t.kind}`} onClick={() => st.dismiss(t.id)}>{t.text}</div>
        ))}
      </div>
    </div>
  );
}
