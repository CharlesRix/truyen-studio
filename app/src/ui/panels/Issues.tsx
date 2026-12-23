// Vấn đề: soát lỗi tự động + danh sách issue đã lưu (audit, ghi chú người dùng).
import { useEffect, useMemo, useState } from 'react';
import { LINT_LABELS, type LintCheck } from '../../core/edit/lint';
import type { Issue } from '../../core/types';
import { api } from '../api';
import { run, useStore } from '../store';
import { useScope } from './Review';

const SEV = { high: 'cao', medium: 'vừa', low: 'thấp' } as const;
const TYPE_LABEL: Record<string, string> = {
  ...LINT_LABELS,
  omission: 'Thiếu ý',
  meaning: 'Sai nghĩa',
  pronoun: 'Xưng hô / đại từ',
  name_title: 'Tên, danh xưng',
  format: 'Định dạng',
  source_uncertain: 'Nguồn chưa chắc',
};

export function Issues() {
  const proj = useStore((s) => s.proj);
  const chapterId = useStore((s) => s.chapterId);
  const [tab, setTab] = useState<'lint' | 'saved'>('lint');
  const scope = useScope();
  const [lint, setLint] = useState<Issue[] | null>(null);
  const [saved, setSaved] = useState<Issue[]>([]);
  const [busy, setBusy] = useState(false);
  const [type, setType] = useState('');
  const [status, setStatus] = useState<'open' | 'all'>('open');
  const [onlyCur, setOnlyCur] = useState(false);
  const [off, setOff] = useState<Record<string, boolean>>({ name_missing: true, quotes: true });
  const [limit, setLimit] = useState(200);

  useEffect(() => {
    if (proj) api.issues().then((r) => setSaved(r.issues)).catch(() => {});
  }, [proj?.dir]);

  const list = tab === 'lint' ? (lint ?? []) : saved;
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of list) if (tab === 'lint' || status === 'all' || (i.status ?? 'open') === 'open') m.set(i.type, (m.get(i.type) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [list, tab, status]);
  const shown = list.filter(
    (i) => (!type || i.type === type) && (tab === 'lint' || status === 'all' || (i.status ?? 'open') === 'open') && (!onlyCur || i.chapter === chapterId),
  );

  if (!proj) return <div className="pane-empty">Chưa mở project.</div>;

  const runLint = async () => {
    const chapters = scope.chapters();
    if (chapters === null) return useStore.getState().toast('info', 'Hãy mở một chương trước.');
    setBusy(true);
    const checks: Record<string, boolean> = {};
    for (const k of Object.keys(off)) if (off[k]) checks[k] = false;
    const r = await run(() => api.lint({ chapters, checks }));
    setBusy(false);
    if (r) {
      setLint(r.issues);
      setType('');
      setLimit(200);
    }
  };
  const setSt = async (id: string, st: Issue['status']) => {
    const next = saved.map((i) => (i.id === id ? { ...i, status: st } : i));
    setSaved(next);
    await run(() => api.saveIssues(next));
  };

  return (
    <div className="panel" data-guide="issues">
      <div className="tabs">
        <button className={tab === 'lint' ? 'on' : ''} onClick={() => (setTab('lint'), setType(''))}>Soát lỗi tự động</button>
        <button className={tab === 'saved' ? 'on' : ''} onClick={() => (setTab('saved'), setType(''))}>Đã ghi nhận ({saved.filter((i) => (i.status ?? 'open') === 'open').length})</button>
      </div>
      {tab === 'lint' ? (
        <>
          <div className="panel-bar wrap">
            {scope.ui}
            <span className="grow" />
            <button className="btn sm primary" onClick={runLint} disabled={busy}>{busy ? 'Đang soát…' : 'Soát lỗi'}</button>
          </div>
          <div className="panel-bar wrap checks">
            {(Object.keys(LINT_LABELS) as LintCheck[]).map((k) => (
              <label key={k} className="chk"><input type="checkbox" checked={!off[k]} onChange={(e) => setOff({ ...off, [k]: !e.target.checked })} /> {LINT_LABELS[k]}</label>
            ))}
          </div>
        </>
      ) : (
        <div className="panel-bar wrap">
          <select value={status} onChange={(e) => setStatus(e.target.value as 'open' | 'all')}>
            <option value="open">Chưa xử lý</option>
            <option value="all">Tất cả</option>
          </select>
          <label className="chk"><input type="checkbox" checked={onlyCur} onChange={(e) => setOnlyCur(e.target.checked)} /> chỉ chương đang mở</label>
        </div>
      )}
      {!!counts.length && (
        <div className="panel-bar wrap chips">
          <button className={`pill${!type ? ' on' : ''}`} onClick={() => setType('')}>Tất cả</button>
          {counts.map(([t, n]) => (
            <button key={t} className={`pill${type === t ? ' on' : ''}`} onClick={() => setType(t)}>{TYPE_LABEL[t] ?? t} <b>{n}</b></button>
          ))}
        </div>
      )}
      <div className="scroll">
        {tab === 'lint' && lint === null && <div className="pad muted">Kiểm tra lớp đang hiệu đính so với raw: sót chữ gốc, đoạn trống, độ dài bất thường, tên viết sai, lọt mã, đánh dấu 〔CẦN SOÁT〕, dấu câu. Lỗi dấu câu và tên riêng có thể sửa hàng loạt ở “Duyệt thay đổi → Sửa lỗi tự động”.</div>}
        {tab === 'lint' && lint && !lint.length && <div className="pad muted">Không phát hiện vấn đề nào.</div>}
        {shown.slice(0, limit).map((i) => (
          <div key={i.id} className={`issue sev-${i.severity}${i.status && i.status !== 'open' ? ' closed' : ''}`} onClick={() => useStore.getState().openChapter(i.chapter, i.seg ?? 0)}>
            <div className="prop-head">
              <span className="loc">ch.{i.chapter}{i.seg !== undefined ? ` · đ.${i.seg + 1}` : ''}</span>
              <span className="rule">{TYPE_LABEL[i.type] ?? i.type}</span>
              <span className={`badge sev-${i.severity}`}>{SEV[i.severity]}</span>
              {i.source === 'audit' && <span className="badge">audit</span>}
              <span className="grow" />
              {tab === 'saved' && (
                <span onClick={(e) => e.stopPropagation()}>
                  {(i.status ?? 'open') === 'open' ? (
                    <>
                      <button className="link" onClick={() => setSt(i.id, 'fixed')}>đã sửa</button>
                      <button className="link" onClick={() => setSt(i.id, 'ignored')}>bỏ qua</button>
                    </>
                  ) : (
                    <button className="link" onClick={() => setSt(i.id, 'open')}>mở lại ({i.status === 'fixed' ? 'đã sửa' : 'đã bỏ qua'})</button>
                  )}
                </span>
              )}
            </div>
            <div>{i.explanation}</div>
            {i.raw_quote && <div className="zh small muted">{i.raw_quote}</div>}
            {i.vi_quote && <div className="small"><span className="muted">Hiện tại: </span>{i.vi_quote}</div>}
            {i.suggestion && <div className="small"><span className="muted">Gợi ý: </span><span className="sugtext">{i.suggestion}</span></div>}
          </div>
        ))}
        {shown.length > limit && <button className="btn more" onClick={() => setLimit(limit + 400)}>Hiện thêm ({shown.length - limit} mục nữa)</button>}
      </div>
    </div>
  );
}
