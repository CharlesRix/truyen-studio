// Danh sách chương. Chỉ vẽ các dòng đang nhìn thấy nên truyện vài nghìn chương vẫn cuộn mượt.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChapterMeta } from '../../core/types';
import { api } from '../api';
import { run, useStore } from '../store';

const ROW = 46;
// Mảng rỗng cố định: selector trả về mảng mới mỗi lần sẽ làm React lặp vô hạn khi chưa mở truyện.
const NO_CHAPTERS: ChapterMeta[] = [];

export function ChapterList() {
  const chapters = useStore((s) => s.proj?.project.chapters ?? NO_CHAPTERS);
  const target = useStore((s) => s.proj?.project.settings.targetLayer ?? 'edit');
  const current = useStore((s) => s.chapterId);
  const openChapter = useStore((s) => s.openChapter);
  const [q, setQ] = useState('');
  const [only, setOnly] = useState<'all' | 'todo' | 'empty'>('all');
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(400);
  const [menu, setMenu] = useState<{ id: number; title: string; x: number; y: number } | null>(null);
  const [rename, setRename] = useState<{ id: number; value: string } | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    // "12-40" lọc theo khoảng số chương.
    const range = /^(\d+)\s*[-–]\s*(\d+)$/.exec(t);
    return chapters.filter((c) => {
      if (only === 'todo' && c.done >= c.n) return false;
      if (only === 'empty' && (c.filled[target] ?? 0) > 0) return false;
      if (!t) return true;
      if (range) return c.id >= Number(range[1]) && c.id <= Number(range[2]);
      return c.title.toLowerCase().includes(t) || String(c.id) === t;
    });
  }, [chapters, q, only, target]);
  const totalDone = chapters.reduce((a, c) => a + c.done, 0);
  const total = chapters.reduce((a, c) => a + c.n, 0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeight(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Đưa chương đang mở vào tầm nhìn.
  useEffect(() => {
    const el = ref.current;
    const i = list.findIndex((c) => c.id === current);
    if (!el || i < 0) return;
    const y = i * ROW;
    if (y < el.scrollTop || y + ROW > el.scrollTop + el.clientHeight) el.scrollTop = Math.max(0, y - el.clientHeight / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, list.length]);

  const from = Math.max(0, Math.floor(top / ROW) - 8);
  const to = Math.min(list.length, Math.ceil((top + height) / ROW) + 8);

  useEffect(() => {
    if (!menu) return;
    const off = () => setMenu(null);
    window.addEventListener('click', off);
    return () => window.removeEventListener('click', off);
  }, [menu]);

  const doRename = async () => {
    if (!rename) return;
    const { id, value } = rename;
    setRename(null);
    if (!value.trim()) return;
    const r = await run(() => api.renameChapter(id, value.trim()));
    if (r) useStore.getState().patchProject({ project: r.project });
  };
  const doDelete = async (id: number, title: string) => {
    const st = useStore.getState();
    if (!confirm(`Xoá hẳn chương ${id} “${title}” cùng mọi bản dịch của nó? Không hoàn tác được.`)) return;
    const r = await run(() => api.deleteChapters([id]), 'Đã xoá chương.');
    if (!r) return;
    st.patchProject({ project: r.project });
    if (st.chapterId === id) {
      const next = r.project.chapters.find((c) => c.id > id) ?? r.project.chapters[r.project.chapters.length - 1];
      if (next) await st.openChapter(next.id);
      else useStore.setState({ chapterId: null, chapter: null, conv: [], attrs: [] });
    }
  };

  return (
    <div className="panel chapters">
      <div className="panel-bar">
        <input className="grow" placeholder="Lọc: tên, số, hoặc 12-40" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={only} onChange={(e) => setOnly(e.target.value as typeof only)} title="Lọc theo tiến độ">
          <option value="all">Tất cả</option>
          <option value="todo">Chưa duyệt xong</option>
          <option value="empty">Chưa có bản dịch</option>
        </select>
      </div>
      <div className="progress-line" title={`${totalDone}/${total} đoạn đã duyệt`}>
        <div style={{ width: total ? (100 * totalDone) / total + '%' : 0 }} />
      </div>
      <div className="list" ref={ref} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
        <div style={{ height: list.length * ROW, position: 'relative' }}>
          {list.slice(from, to).map((c, n) => {
            const filled = c.filled[target] ?? 0;
            return (
              <button
                key={c.id}
                className={`ch${c.id === current ? ' cur' : ''}`}
                style={{ position: 'absolute', top: (from + n) * ROW, height: ROW, left: 0, right: 0 }}
                onClick={() => openChapter(c.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  const box = e.currentTarget.closest('.panel')!.getBoundingClientRect();
                  setMenu({ id: c.id, title: c.title, x: Math.min(e.clientX - box.left, box.width - 150), y: e.clientY - box.top });
                }}
                title="Bấm phải để đổi tên hoặc xoá chương"
              >
                {rename?.id === c.id ? (
                  <input
                    className="grow"
                    autoFocus
                    value={rename.value}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRename({ id: c.id, value: e.target.value })}
                    onKeyDown={(e) => (e.key === 'Enter' ? doRename() : e.key === 'Escape' && setRename(null))}
                    onBlur={doRename}
                  />
                ) : (
                  <span className="ch-title">{c.title}</span>
                )}
                <span className="ch-meta" title={`${c.done}/${c.n} đoạn đã duyệt · ${filled}/${c.n} đoạn có nội dung ở lớp hiệu đính`}>
                  {c.done === c.n && c.n > 0 ? 'xong' : filled === 0 ? 'chưa dịch' : `${Math.round((100 * c.done) / Math.max(1, c.n))}%`}
                </span>
                <span className="ch-bar" aria-hidden="true">
                  <i className="has" style={{ width: (100 * filled) / Math.max(1, c.n) + '%' }} />
                  <i className="ok" style={{ width: (100 * c.done) / Math.max(1, c.n) + '%' }} />
                </span>
              </button>
            );
          })}
        </div>
        {!list.length && <div className="pane-empty">{chapters.length ? 'Không có chương khớp.' : 'Chưa có chương. Dùng “Nhập” để thêm file tiếng Trung.'}</div>}
      </div>
      {menu && (
        <div className="menu ctx" style={{ left: menu.x, top: menu.y }}>
          <button onClick={() => setRename({ id: menu.id, value: menu.title })}>Đổi tên chương</button>
          <button className="danger" onClick={() => doDelete(menu.id, menu.title)}>Xoá chương…</button>
        </div>
      )}
      <div className="panel-foot muted small">{list.length === chapters.length ? `${chapters.length.toLocaleString('vi')} chương` : `${list.length.toLocaleString('vi')}/${chapters.length.toLocaleString('vi')} chương`}</div>
    </div>
  );
}
