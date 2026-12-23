// Dịch nhanh kiểu QT: dán tiếng Trung, xem Hán Việt và VietPhrase ngay.
import { useEffect, useState } from 'react';
import { layout, piecesToText, type Tok } from '../../core/engine/translate';
import { api } from '../api';
import { useStore } from '../store';

export function Quick() {
  const [text, setText] = useState('');
  const [paras, setParas] = useState<Array<{ raw: string; vp: Tok[]; hv: Tok[] }>>([]);
  const [mode, setMode] = useState<'one' | 'all' | 'hv'>('one');
  const fontSize = useStore((s) => s.fontSize);

  useEffect(() => {
    if (!text.trim()) return setParas([]);
    const t = setTimeout(() => {
      api.translate(text).then((r) => setParas(r.paras)).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [text]);

  const lines = paras.map((p) => (mode === 'hv' ? piecesToText(layout(p.hv, p.raw, 'one', false)) : piecesToText(layout(p.vp, p.raw, mode))));
  return (
    <div className="panel quick">
      <div className="panel-bar">
        <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
          <option value="one">VietPhrase một nghĩa</option>
          <option value="all">VietPhrase (mọi nghĩa)</option>
          <option value="hv">Hán Việt</option>
        </select>
        <span className="grow" />
        <button className="btn sm" disabled={!lines.length} onClick={() => navigator.clipboard?.writeText(lines.join('\n')).then(() => useStore.getState().toast('ok', 'Đã chép bản dịch.'))}>Chép kết quả</button>
      </div>
      <div className="quick-body" style={{ fontSize }}>
        <textarea className="zh" placeholder="Dán tiếng Trung vào đây…" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        <div className="quick-out">
          {lines.map((l, i) => (
            <p key={i}>{l || ' '}</p>
          ))}
          {!lines.length && <p className="muted">Bản dịch hiện ở đây.</p>}
        </div>
      </div>
    </div>
  );
}
