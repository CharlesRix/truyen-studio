// Dịch nhanh kiểu QT: dán bản gốc (Trung, Anh, Hàn đều được), xem bản máy và phiên âm ngay.
import { useEffect, useState } from 'react';
import { layout, piecesToText, type Tok } from '../../core/engine/translate';
import { LANG_INFO, type Lang } from '../../core/lang/lang';
import { api } from '../api';
import { useStore } from '../store';

export function Quick() {
  const [text, setText] = useState('');
  const [paras, setParas] = useState<Array<{ raw: string; vp: Tok[]; hv: Tok[] }>>([]);
  const [mode, setMode] = useState<'one' | 'all' | 'hv'>('one');
  const [lang, setLang] = useState<Lang>('zh');
  const [err, setErr] = useState('');
  const fontSize = useStore((s) => s.fontSize);

  useEffect(() => {
    if (!text.trim()) return setParas([]);
    const t = setTimeout(() => {
      api.translate(text).then((r) => (setParas(r.paras), setLang(r.lang), setErr(r.error))).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [text]);

  const info = LANG_INFO[lang];
  const view = mode === 'hv' && !info.tag.hv ? 'one' : mode;
  const lines = paras.map((p) => (view === 'hv' ? piecesToText(layout(p.hv, p.raw, 'one', false)) : piecesToText(layout(p.vp, p.raw, view))));
  return (
    <div className="panel quick">
      <div className="panel-bar">
        <select value={view} onChange={(e) => setMode(e.target.value as typeof mode)}>
          <option value="one">{info.layer.vp}</option>
          <option value="all">{info.layer.vpall}</option>
          {info.tag.hv && <option value="hv">{info.layer.hv}</option>}
        </select>
        {!!lines.length && <span className="muted small">nhận ra {info.name}</span>}
        <span className="grow" />
        <button className="btn sm" disabled={!lines.length} onClick={() => navigator.clipboard?.writeText(lines.join('\n')).then(() => useStore.getState().toast('ok', 'Đã chép bản dịch.'))}>Chép kết quả</button>
      </div>
      <div className="quick-body" style={{ fontSize }}>
        <textarea className="zh" placeholder="Dán tiếng Trung, tiếng Anh hoặc tiếng Hàn vào đây…" value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
        <div className="quick-out">
          {err && <p className="muted">{err}</p>}
          {lines.map((l, i) => (
            <p key={i}>{l || ' '}</p>
          ))}
          {!lines.length && <p className="muted">Bản dịch hiện ở đây.</p>}
        </div>
      </div>
    </div>
  );
}
