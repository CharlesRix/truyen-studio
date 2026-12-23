// Đầu trang: chương đang mở, ô lệnh, hoàn tác, thêm khung, trạng thái AI.
import { LayoutPanelLeft, Search, Sparkles, Undo2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { TOOLS } from './workspaces';

interface Props {
  onPanel: (id: string, component: string, title: string, params?: Record<string, unknown>) => void;
  onReset: () => void;
  onUndo: (id?: string) => void;
}

export function TopBar({ onPanel, onReset, onUndo }: Props) {
  const app = useStore((s) => s.app);
  const proj = useStore((s) => s.proj)!;
  const chapterId = useStore((s) => s.chapterId);
  const [menu, setMenu] = useState<null | 'win' | 'hist'>(null);
  const st = useStore.getState();
  useEffect(() => {
    if (!menu) return;
    const off = () => setMenu(null);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && off();
    window.addEventListener('click', off);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('click', off);
      window.removeEventListener('keydown', esc);
    };
  }, [menu]);

  const chapters = proj.project.chapters;
  const title = chapters.find((c) => c.id === chapterId)?.title;
  const history = proj.history;
  const ai = app?.ai.baseUrl && app.ai.model ? app.ai.model : '';
  return (
    <header className="topbar">
      <div className="crumb">
        <span className="crumb-book">{proj.project.name}</span>
        <h1 title={title}>{title ?? (chapters.length ? 'Chưa mở chương' : 'Truyện chưa có chương')}</h1>
      </div>
      <button className="cmd" onClick={() => st.setPalette(true)}>
        <Search size={16} />
        <span>Tìm chương, khung, lệnh</span>
        <kbd>Ctrl K</kbd>
      </button>
      <div className="menu-wrap" data-guide="undo" onClick={(e) => e.stopPropagation()}>
        <button className="btn ghost" disabled={!history.length} aria-expanded={menu === 'hist'} onClick={() => setMenu(menu === 'hist' ? null : 'hist')} title="Hoàn tác các thao tác hàng loạt"><Undo2 size={16} /> Hoàn tác</button>
        {menu === 'hist' && (
          <div className="menu right">
            <div className="menu-h">Hoàn tác về trước thao tác…</div>
            {[...history].reverse().slice(0, 12).map((h) => (
              <button key={h.id} onClick={() => (setMenu(null), onUndo(h.id))}>
                {h.label}
                <span className="muted small"> · {new Date(h.time).toLocaleString('vi')}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="menu-wrap" data-guide="windows" onClick={(e) => e.stopPropagation()}>
        <button className="btn ghost" aria-expanded={menu === 'win'} onClick={() => setMenu(menu === 'win' ? null : 'win')} title="Thêm khung vào không gian đang mở"><LayoutPanelLeft size={16} /> Khung</button>
        {menu === 'win' && (
          <div className="menu right">
            <div className="menu-h">Công cụ</div>
            {TOOLS.map(([id, comp, t]) => <button key={id} onClick={() => (setMenu(null), onPanel(id, comp, t))}>{t}</button>)}
            <div className="menu-h">Lớp văn bản</div>
            {proj.project.layers.map((l) => <button key={l.id} onClick={() => (setMenu(null), onPanel('L:' + l.id, 'text', l.name, { layer: l.id }))}>{l.name}</button>)}
            <div className="menu-sep" />
            <button onClick={() => (setMenu(null), onReset())}>Đặt lại bố cục không gian này</button>
          </div>
        )}
      </div>
      <button className={`btn ghost ai${ai ? ' ready' : ''}`} onClick={() => st.setDialog('settings', 'ai')} title={ai ? `AI: ${ai}` : 'Kết nối tài khoản AI để tra từ khó và phân tích người nói'}>
        <Sparkles size={16} /> {ai ? 'AI sẵn sàng' : 'Kết nối AI'}
      </button>
    </header>
  );
}
