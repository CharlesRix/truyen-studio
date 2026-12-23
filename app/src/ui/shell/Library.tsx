// Tủ truyện: trang đầu của app. Mỗi truyện là một cuốn sách đóng chỉ; bên cạnh là chỗ thả file và tạo truyện.
import { ArrowRight, BookOpen, CircleQuestionMark, HardDrive, PackageOpen, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { DropZone, enterProject, quickStart } from '../dialogs';
import { fmtBytes, saveFile } from '../files';
import { openSample } from '../guide/sample';
import { run, useStore } from '../store';

const COVERS = 6;
/** Màu bìa cố định theo id truyện. */
function coverOf(id: string): number {
  let h = 0;
  for (const c of id) h = (h * 31 + c.codePointAt(0)!) >>> 0;
  return h % COVERS;
}

export function Library() {
  const app = useStore((s) => s.app);
  const proj = useStore((s) => s.proj);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const st = useStore.getState();
  const open = async (id: string) => {
    if (proj?.dir === id) return st.setDialog(null);
    setBusy(true);
    const p = await run(() => api.open(id));
    setBusy(false);
    if (p) await enterProject(p);
  };
  const create = async () => {
    const p = await run(() => api.create(name.trim()));
    if (p) {
      await enterProject(p);
      st.setDialog('import');
    }
  };
  const remove = async (id: string, title: string) => {
    if (!confirm(`Xoá hẳn truyện “${title}” khỏi trình duyệt này? Không hoàn tác được — hãy tải gói sao lưu trước nếu còn cần.`)) return;
    const s = await run(() => api.deleteProject(id), `Đã xoá “${title}”.`);
    if (s) {
      useStore.setState({ app: s });
      if (proj?.dir === id) st.setProject(null);
    }
  };
  const backup = async (id: string) => {
    const r = await run(() => api.packProject(id));
    if (r) saveFile(r.file);
  };
  const projects = app?.projects ?? [];
  return (
    <div className="lib">
      <header className="lib-head">
        <div>
          <h1>Tủ truyện</h1>
          <p>Dịch thô, đối chiếu và hiệu đính truyện Trung, Anh, Hàn sang Việt. Mọi thứ nằm trong máy của bạn, không gửi lên máy chủ nào.</p>
        </div>
        {proj && <button className="btn primary" onClick={() => st.setDialog(null)}>Về bàn dịch <ArrowRight size={16} /></button>}
      </header>
      <div className="lib-body">
        <section className="shelf" aria-label="Truyện của bạn">
          {projects.map((p) => (
            <article key={p.id} className={`book${proj?.dir === p.id ? ' cur' : ''}`}>
              <button className={`cover c${coverOf(p.id)}`} disabled={busy} onClick={() => open(p.id)} title={`Mở “${p.name}”`}>
                <span className="cover-title">{p.name}</span>
                <span className="cover-foot">{p.chapters.toLocaleString('vi')} chương</span>
              </button>
              <div className="book-meta">
                <span className="muted small grow">{proj?.dir === p.id ? 'Đang mở' : 'Sửa ' + new Date(p.updated).toLocaleDateString('vi')}</span>
                <button className="icon-btn" title="Tải gói sao lưu .qtpkg" aria-label={`Sao lưu ${p.name}`} onClick={() => backup(p.id)}><PackageOpen size={16} /></button>
                <button className="icon-btn danger" title="Xoá truyện" aria-label={`Xoá ${p.name}`} onClick={() => remove(p.id, p.name)}><Trash2 size={16} /></button>
              </div>
            </article>
          ))}
          {!projects.length && (
            <div className="shelf-empty">
              <span className="cover ghost-cover" aria-hidden="true" />
              <div>
                <h2>Tủ còn trống</h2>
                <p className="muted">Thả một file truyện tiếng Trung, Anh hoặc Hàn vào ô bên cạnh. App tự nhận ngôn ngữ, tách chương, đặt tên theo file rồi mở chương đầu.</p>
                <p className="muted">Chưa có file? Mở truyện mẫu để xem app làm được gì.</p>
                <div className="row wrap">
                  <button
                    className="btn primary"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      await openSample();
                      setBusy(false);
                    }}
                  >
                    <BookOpen size={16} /> Mở truyện mẫu
                  </button>
                  <button className="btn" onClick={() => st.openGuide()}><CircleQuestionMark size={16} /> Xem hướng dẫn</button>
                </div>
              </div>
            </div>
          )}
        </section>
        <aside className="lib-side">
          <DropZone
            busy={busy}
            hint="Thả truyện vào đây: file .txt, .docx, .doc tiếng Trung, Anh hoặc Hàn, thư mục chương, file .zip, hoặc gói .qtpkg đã sao lưu"
            onFiles={async (f) => {
              setBusy(true);
              await quickStart(f);
              setBusy(false);
            }}
          />
          <form
            className="lib-new"
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) void create();
            }}
          >
            <label htmlFor="new-book">Hoặc tạo truyện trống</label>
            <div className="row">
              <input id="new-book" className="grow" placeholder="Tên truyện" value={name} onChange={(e) => setName(e.target.value)} />
              <button className="btn" disabled={!name.trim()}><Plus size={16} /> Tạo</button>
            </div>
          </form>
          {app?.storage && (
            <button className="lib-storage" onClick={() => st.setDialog('settings', 'storage')} title="Quản lý lưu trữ">
              <HardDrive size={16} />
              <span className="grow">Đang dùng {fmtBytes(app.storage.used)} trên {fmtBytes(app.storage.quota)}</span>
              <ArrowRight size={14} />
            </button>
          )}
        </aside>
      </div>
    </div>
  );
}
