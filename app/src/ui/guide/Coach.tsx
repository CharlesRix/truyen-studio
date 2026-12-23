// Dẫn từng bước: khoanh chỗ cần bấm trên màn hình và hiện thẻ chỉ dẫn bên cạnh. Không chặn thao tác của người dùng.
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { featureById, type Act } from './features';
import { Rich } from './Guide';

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Phần tử đầu tiên đang hiện trên màn hình trong các selector đã cho. */
function find(at: string[] | undefined): HTMLElement | null {
  for (const sel of at ?? [])
    for (const el of document.querySelectorAll<HTMLElement>(sel)) if (el.offsetWidth && el.offsetHeight) return el;
  return null;
}

/** Phần đang nhìn thấy của phần tử, sau khi cắt theo mép màn hình và các khung cuộn chứa nó; khuất hẳn thì null. */
function visible(el: HTMLElement): Box | null {
  const r = el.getBoundingClientRect();
  let { left, top, right, bottom } = r;
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (getComputedStyle(p).overflow === 'visible') continue;
    const c = p.getBoundingClientRect();
    left = Math.max(left, c.left);
    top = Math.max(top, c.top);
    right = Math.min(right, c.right);
    bottom = Math.min(bottom, c.bottom);
  }
  if (right - left < 4 || bottom - top < 4) return null;
  const x = Math.max(4, left - 5);
  const y = Math.max(4, top - 5);
  return { x, y, w: Math.min(innerWidth - 4, right + 5) - x, h: Math.min(innerHeight - 4, bottom + 5) - y };
}

/** Chỗ cần mở ở bước này: của chính bước, hoặc của bước gần nhất phía trước. */
const actAt = (id: string, step: number): Act | undefined => {
  const f = featureById(id);
  for (let i = step; f && i >= 0; i--) if (f.steps[i]?.go) return f.steps[i].go;
  return f?.go;
};

export function Coach({ onAct }: { onAct: (a: Act) => void }) {
  const coach = useStore((s) => s.coach)!;
  const f = featureById(coach.id)!;
  const step = f.steps[coach.step];
  const [box, setBox] = useState<Box | null>(null);
  const [lost, setLost] = useState(false);
  const did = useRef<Act | undefined>(undefined);
  const st = useStore.getState();

  useEffect(() => {
    const act = actAt(coach.id, coach.step);
    if (act && act !== did.current) onAct(act);
    did.current = act;
    let el: HTMLElement | null = null;
    let miss = 0;
    const look = () => {
      const now = find(step.at);
      if (now !== el) {
        el = now;
        el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
      miss = el ? 0 : miss + 1;
      setLost(!!step.at && miss > 8);
      const next = el && visible(el);
      if (!next) return setBox(null);
      setBox((b) => (b && b.x === next.x && b.y === next.y && b.w === next.w && b.h === next.h ? b : next));
    };
    look();
    const t = setInterval(look, 120);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coach.id, coach.step]);

  const last = coach.step === f.steps.length - 1;
  // Thẻ đứng ở nửa màn hình đối diện để không che chỗ đang chỉ.
  const left = !!box && box.x + box.w / 2 > innerWidth / 2;
  const top = !!box && box.y > innerHeight * 0.55;
  return (
    <>
      {box && <div className="coach-ring" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} aria-hidden="true" />}
      <div className={`coach${left ? ' left' : ''}${top ? ' top' : ''}`} role="region" aria-label={`Hướng dẫn: ${f.title}`}>
        <div className="coach-head">
          <b className="grow">{f.title}</b>
          <span className="tnum">{coach.step + 1}/{f.steps.length}</span>
          <button className="icon-btn" onClick={() => st.setCoach(null)} aria-label="Đóng hướng dẫn"><X size={16} /></button>
        </div>
        <p aria-live="polite"><Rich text={step.text} /></p>
        {lost && <button className="link" onClick={() => onAct(actAt(coach.id, coach.step)!)}>Mở lại chỗ này</button>}
        <div className="row">
          <button className="btn sm ghost" onClick={() => (st.setCoach(null), st.openGuide(f.id))}>Mục lục</button>
          <span className="grow" />
          {coach.step > 0 && <button className="btn sm" onClick={() => st.setCoach({ ...coach, step: coach.step - 1 })}>Lùi</button>}
          <button className="btn sm primary" onClick={() => st.setCoach(last ? null : { ...coach, step: coach.step + 1 })}>{last ? 'Xong' : 'Tiếp'}</button>
        </div>
      </div>
    </>
  );
}
