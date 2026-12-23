// Ngăn Hướng dẫn: mô tả từng tính năng, các bước, nút làm thử và lối sang hệ thống issue.
import { BookOpen, Bug, ChevronDown, CircleQuestionMark, Footprints, Lightbulb, Star } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Modal } from '../dialogs';
import { useStore } from '../store';
import { FEATURES, featureById, GUIDE } from './features';
import { APP_VERSION, issueUrl, REPO } from './links';
import { openSample } from './sample';

/** Chữ trong **…** in đậm. */
export function Rich({ text }: { text: string }) {
  return <>{text.split('**').map((s, i) => (i % 2 ? <b key={i}>{s}</b> : s))}</>;
}

/** Bắt đầu dẫn từng bước; tính năng cần chương mà chưa có thì mở truyện mẫu trước. */
export async function startCoach(id: string) {
  const f = featureById(id);
  if (!f) return;
  const st = useStore.getState();
  if (f.needsChapter && !st.proj?.project.chapters.length && !(await openSample())) return;
  st.setCoach({ id, step: 0 });
}

export function GuideDialog() {
  const topic = useStore((s) => s.guideTopic);
  const hasChapter = useStore((s) => !!s.proj?.project.chapters.length);
  const [open, setOpen] = useState<string>(featureById(topic)?.id ?? FEATURES[0].id);
  const [busy, setBusy] = useState(false);
  const cur = useRef<HTMLElement>(null);
  const st = useStore.getState();
  // Có ngoặc nhọn: Chromium đời mới cho scrollIntoView trả về Promise, không được để lọt ra khỏi effect.
  useEffect(() => {
    cur.current?.scrollIntoView({ block: 'start' });
  }, []);
  const go = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    await fn();
    setBusy(false);
  };
  return (
    <Modal title="Hướng dẫn" onClose={() => st.setDialog(null)} wide>
      <div className="guide-top">
        <p>Chọn một tính năng để xem cách dùng. Bấm <b>Làm thử từng bước</b> để app mở đúng chỗ và khoanh lại cho bạn.</p>
        <button className="btn" disabled={busy} onClick={() => go(async () => (await openSample()) && st.setDialog(null))}><BookOpen size={16} /> Mở truyện mẫu</button>
      </div>
      {GUIDE.map((g) => (
        <section key={g.title} className="guide-group">
          <h4>{g.title}</h4>
          {g.items.map((f) => {
            const on = open === f.id;
            return (
              <article key={f.id} ref={on && f.id === topic ? cur : undefined} className={`guide-item${on ? ' on' : ''}`}>
                <button className="guide-head" aria-expanded={on} onClick={() => setOpen(on ? '' : f.id)}>
                  <span className="grow"><b>{f.title}</b><span className="muted small">{f.what}</span></span>
                  <ChevronDown size={18} />
                </button>
                {on && (
                  <div className="guide-body">
                    <ol>{f.steps.map((s, i) => <li key={i}><Rich text={s.text} /></li>)}</ol>
                    <button className="btn primary" disabled={busy} onClick={() => go(() => startCoach(f.id))}><Footprints size={16} /> Làm thử từng bước</button>
                    <a className="btn ghost" href={issueUrl('hoi-cach-dung', f.title)} target="_blank" rel="noreferrer">Hỏi về phần này</a>
                    {f.needsChapter && !hasChapter && <span className="muted small">App sẽ mở truyện mẫu để bạn thử.</span>}
                  </div>
                )}
              </article>
            );
          })}
        </section>
      ))}
      <section className="guide-foot">
        <h4>Cần báo lỗi hoặc góp ý?</h4>
        <p className="muted small">Các nút dưới mở trang issue trên GitHub trong trình duyệt. App không tự gửi gì; phiếu hiện công khai, đừng dán nội dung truyện hay thông tin riêng.</p>
        <div className="row wrap">
          <a className="btn" href={issueUrl('bao-loi')} target="_blank" rel="noreferrer"><Bug size={16} /> Báo lỗi</a>
          <a className="btn" href={issueUrl('de-xuat')} target="_blank" rel="noreferrer"><Lightbulb size={16} /> Đề xuất tính năng</a>
          <a className="btn" href={issueUrl('hoi-cach-dung')} target="_blank" rel="noreferrer"><CircleQuestionMark size={16} /> Hỏi cách dùng</a>
        </div>
        <p className="muted small"><Star size={13} /> Thấy app có ích? <a href={REPO} target="_blank" rel="noreferrer">Tặng một star trên GitHub</a> để tác giả biết có người dùng. Phiên bản {APP_VERSION}.</p>
      </section>
    </Modal>
  );
}
