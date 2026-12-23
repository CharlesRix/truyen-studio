// Thanh đáy: chuyển chương, kéo tới đoạn, tiến độ duyệt, nhãn người nói, cỡ chữ.
import { AArrowDown, AArrowUp, ChevronLeft, ChevronRight, MessagesSquare } from 'lucide-react';
import { useStore } from '../store';

export function BottomBar() {
  const chapters = useStore((s) => s.proj!.project.chapters);
  const chapterId = useStore((s) => s.chapterId);
  const chapter = useStore((s) => s.chapter);
  const loading = useStore((s) => s.loading);
  const seg = useStore((s) => s.seg);
  const fontSize = useStore((s) => s.fontSize);
  const showSpeakers = useStore((s) => s.showSpeakers);
  const st = useStore.getState();
  const idx = chapters.findIndex((c) => c.id === chapterId);
  const go = (d: number) => {
    const c = chapters[idx + d];
    if (c) st.openChapter(c.id);
  };
  const n = chapter?.segs.length ?? 0;
  const done = chapter ? chapter.segs.filter((s) => s.st === 2).length : 0;
  const pct = n ? Math.round((100 * done) / n) : 0;
  return (
    <footer className="deck">
      <div className="deck-nav">
        <button className="icon-btn" onClick={() => go(-1)} disabled={idx <= 0} title="Chương trước (Ctrl+Alt+←)" aria-label="Chương trước"><ChevronLeft size={18} /></button>
        {chapters.length > 600 ? (
          <input
            key={chapterId ?? 'none'}
            type="number"
            className="num"
            defaultValue={chapterId ?? ''}
            title="Gõ số chương rồi Enter"
            aria-label="Số chương"
            onKeyDown={(e) => {
              const id = Number((e.target as HTMLInputElement).value);
              if (e.key === 'Enter' && chapters.some((c) => c.id === id)) st.openChapter(id);
            }}
          />
        ) : (
          <select aria-label="Chọn chương" value={chapterId ?? ''} onChange={(e) => st.openChapter(Number(e.target.value))}>
            {chapterId === null && <option value="">Chọn chương</option>}
            {chapters.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        )}
        <button className="icon-btn" onClick={() => go(1)} disabled={idx < 0 || idx >= chapters.length - 1} title="Chương sau (Ctrl+Alt+→)" aria-label="Chương sau"><ChevronRight size={18} /></button>
      </div>
      {n > 0 && (
        <>
          <label className="scrub" title="Kéo để nhảy tới đoạn">
            <span className="tnum">Đoạn {Math.min(seg + 1, n)}/{n}</span>
            <input type="range" min={1} max={n} value={Math.min(seg + 1, n)} style={{ '--p': (n > 1 ? (100 * Math.min(seg, n - 1)) / (n - 1) : 100) + '%' } as React.CSSProperties} onChange={(e) => st.setSeg(Number(e.target.value) - 1, 'nav:' + Date.now())} />
          </label>
          <span className="ring-wrap" title={`${done}/${n} đoạn đã duyệt`}>
            <span className="ring" style={{ '--p': pct + '%' } as React.CSSProperties} />
            <span className="tnum">{loading ? 'đang tải…' : `Đã duyệt ${done}/${n}`}</span>
          </span>
        </>
      )}
      {!n && <span className="grow" />}
      <button data-guide="speakers" className={`btn ghost sm${showSpeakers ? ' on' : ''}`} aria-pressed={showSpeakers} onClick={() => st.setShowSpeakers(!showSpeakers)} title="Hiện nhãn người nói → người nghe ở dòng Trung"><MessagesSquare size={15} /> Người nói</button>
      <div className="deck-font">
        <button className="icon-btn" onClick={() => st.setFontSize(fontSize - 1)} title="Chữ nhỏ hơn" aria-label="Chữ nhỏ hơn"><AArrowDown size={18} /></button>
        <span className="tnum">{fontSize}</span>
        <button className="icon-btn" onClick={() => st.setFontSize(fontSize + 1)} title="Chữ to hơn" aria-label="Chữ to hơn"><AArrowUp size={18} /></button>
      </div>
    </footer>
  );
}
