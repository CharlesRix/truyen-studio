// Thanh dọc bên trái: tủ truyện, không gian làm việc, nhập/xuất, cài đặt.
import { CircleQuestionMark, Download, LibraryBig, ListTree, Moon, Settings, Sun, Upload } from 'lucide-react';
import { useStore } from '../store';
import { Mark } from './Mark';
import { WORKSPACES } from './workspaces';

export function Rail({ inLibrary, onLibrary, onWorkspace }: { inLibrary: boolean; onLibrary: () => void; onWorkspace: (id: (typeof WORKSPACES)[number]['id']) => void }) {
  const hasProject = useStore((s) => !!s.proj);
  const ws = useStore((s) => s.workspace);
  const sidebar = useStore((s) => s.sidebar);
  const theme = useStore((s) => s.theme);
  const st = useStore.getState();
  return (
    <nav className="rail" aria-label="Điều hướng chính">
      <button className={`rail-btn rail-home${inLibrary ? ' on' : ''}`} onClick={onLibrary} title="Tủ truyện: mở truyện khác, tạo mới, sao lưu">
        <Mark />
        <span>Tủ truyện</span>
      </button>
      {hasProject && (
        <div className="rail-group" data-guide="workspaces">
          {WORKSPACES.map(({ id, label, hint, icon: Icon }, n) => (
            <button key={id} className={`rail-btn${!inLibrary && ws === id ? ' on' : ''}`} aria-current={!inLibrary && ws === id ? 'page' : undefined} onClick={() => onWorkspace(id)} title={`${hint} (Alt+${n + 1})`}>
              <Icon size={20} />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}
      <span className="grow" />
      {hasProject && !inLibrary && (
        <div className="rail-group">
          <button className={`rail-btn slim${sidebar ? ' lit' : ''}`} aria-pressed={sidebar} onClick={() => st.setSidebar(!sidebar)} title="Ẩn/hiện danh sách chương"><ListTree size={18} /><span>Chương</span></button>
          <button className="rail-btn slim" onClick={() => st.setDialog('import')} title="Nhập raw, bản dịch có sẵn"><Download size={18} /><span>Nhập</span></button>
          <button className="rail-btn slim" onClick={() => st.setDialog('export')} title="Xuất Word, Excel, HTML, TXT, .qtpkg"><Upload size={18} /><span>Xuất</span></button>
        </div>
      )}
      <div className="rail-group">
        <button className="rail-btn slim" onClick={() => st.openGuide()} title="Cách dùng từng tính năng, báo lỗi và góp ý (F1)"><CircleQuestionMark size={18} /><span>Hướng dẫn</span></button>
        <button className="rail-btn slim" onClick={() => st.setTheme(theme === 'dark' ? 'light' : 'dark')} title="Đổi giao diện sáng/tối">{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}<span>{theme === 'dark' ? 'Sáng' : 'Tối'}</span></button>
        <button className="rail-btn slim" onClick={() => st.setDialog('settings', hasProject ? 'project' : 'dict')} title="Cài đặt"><Settings size={18} /><span>Cài đặt</span></button>
      </div>
    </nav>
  );
}
