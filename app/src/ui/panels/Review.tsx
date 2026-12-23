// Duyệt thay đổi hàng loạt: xưng hô, đại từ ngôi ba, tìm/thay, sửa lỗi tự động.
import { useMemo, useRef, useState } from 'react';
import type { ReplaceSpec } from '../../core/edit/replace';
import type { Edit } from '../../core/types';
import { api, type ProposalRow, type SearchHit } from '../api';
import { run, useStore } from '../store';

type Kind = 'address' | 'third' | 'replace' | 'fix';
const KIND_LABEL: Record<Kind, string> = { address: 'Xưng hô', third: 'Ngôi ba', replace: 'Tìm / thay', fix: 'Sửa lỗi tự động' };
const CONF = ['', 'thấp', 'vừa', 'cao'];

export function useScope() {
  const [scope, setScope] = useState<'cur' | 'range' | 'all'>('cur');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const chapters = (): number[] | undefined | null => {
    const st = useStore.getState();
    const all = st.proj?.project.chapters.map((c) => c.id) ?? [];
    if (scope === 'all') return undefined;
    if (scope === 'cur') return st.chapterId === null ? null : [st.chapterId];
    const a = Number(from) || all[0];
    const b = Number(to) || all[all.length - 1];
    return all.filter((id) => id >= Math.min(a, b) && id <= Math.max(a, b));
  };
  const ui = (
    <>
      <select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)} title="Phạm vi chương">
        <option value="cur">Chương hiện tại</option>
        <option value="range">Khoảng chương</option>
        <option value="all">Toàn truyện</option>
      </select>
      {scope === 'range' && (
        <>
          <input type="number" className="num" placeholder="từ" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span>–</span>
          <input type="number" className="num" placeholder="đến" value={to} onChange={(e) => setTo(e.target.value)} />
        </>
      )}
    </>
  );
  return { ui, chapters };
}

function Diff({ before, edits, ctx = 70 }: { before: string; edits: Edit[]; ctx?: number }) {
  const out: React.ReactNode[] = [];
  let pos = 0;
  edits.forEach((ed, i) => {
    let gap = before.slice(pos, ed.s);
    if (i === 0 && gap.length > ctx) gap = '…' + gap.slice(-ctx);
    else if (i > 0 && gap.length > ctx * 2) gap = gap.slice(0, ctx) + ' … ' + gap.slice(-ctx);
    out.push(gap, <del key={'d' + i}>{ed.o}</del>, <ins key={'i' + i}>{ed.n}</ins>);
    pos = ed.e;
  });
  let tail = before.slice(pos);
  if (tail.length > ctx) tail = tail.slice(0, ctx) + '…';
  out.push(tail);
  return <span className="diff">{out}</span>;
}

export function Review() {
  const proj = useStore((s) => s.proj);
  const [kind, setKind] = useState<Kind>('address');
  const scope = useScope();
  const [rows, setRows] = useState<ProposalRow[] | null>(null);
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState('');
  const [minConf, setMinConf] = useState(1);
  const [filter, setFilter] = useState('');
  const [limit, setLimit] = useState(150);
  const [showRaw, setShowRaw] = useState(true);
  const cancel = useRef(false);
  const [spec, setSpec] = useState<ReplaceSpec>({ find: '', replace: '', regex: false, caseSensitive: false, wholeWord: true, keepCase: true, scope: 'all' });
  const [searchLayers, setSearchLayers] = useState<string[]>([]);

  const shown = useMemo(() => {
    if (!rows) return [];
    const t = filter.trim().toLowerCase();
    return rows.filter((r) => r.conf >= minConf && (!t || r.before.toLowerCase().includes(t) || r.rule.toLowerCase().includes(t) || r.raw.includes(t)));
  }, [rows, minConf, filter]);

  if (!proj) return <div className="pane-empty">Chưa mở project.</div>;
  const layers = proj.project.layers;
  const target = layers.find((l) => l.id === proj.project.settings.targetLayer);
  const chars = proj.chars;

  const generate = async () => {
    const chapters = scope.chapters();
    if (chapters === null) return useStore.getState().toast('info', 'Hãy mở một chương trước.');
    if (kind === 'replace' && !spec.find) return useStore.getState().toast('info', 'Nhập nội dung cần tìm.');
    setBusy('Đang tạo đề xuất…');
    setHits(null);
    const r = await run(() => api.proposals({ type: kind, chapters, spec: kind === 'replace' ? spec : undefined }));
    setBusy('');
    if (!r) return;
    setRows(r.proposals);
    setLimit(150);
    // Mặc định chỉ chọn sẵn các mục có độ tin cậy cao.
    setChecked(new Set(r.proposals.filter((p) => p.conf >= 3).map((p) => p.id)));
  };
  const search = async () => {
    const chapters = scope.chapters();
    if (chapters === null) return useStore.getState().toast('info', 'Hãy mở một chương trước.');
    if (!spec.find) return;
    setBusy('Đang tìm…');
    const r = await run(() => api.search({ spec, layers: searchLayers.length ? searchLayers : [proj.project.settings.targetLayer], chapters }));
    setBusy('');
    if (r) {
      setRows(null);
      setHits(r.hits);
      if (r.truncated) useStore.getState().toast('info', 'Kết quả quá nhiều, chỉ hiện 1500 mục đầu.');
    }
  };
  const analyze = async () => {
    const chapters = scope.chapters();
    if (chapters === null) return useStore.getState().toast('info', 'Hãy mở một chương trước.');
    const ids = chapters ?? proj.project.chapters.map((c) => c.id);
    if (ids.length > 5 && !confirm(`Gửi ${ids.length} chương cho AI phân tích người nói và đại từ? Việc này tốn quota và có thể mất vài phút mỗi chương.`)) return;
    cancel.current = false;
    let ok = 0;
    for (let n = 0; n < ids.length && !cancel.current; n++) {
      setBusy(`AI đang phân tích chương ${ids[n]} (${n + 1}/${ids.length})…`);
      try {
        await api.aiAnalyze(ids[n]);
        ok++;
      } catch (e) {
        useStore.getState().toast('err', `Chương ${ids[n]}: ${(e as Error).message}`);
        break;
      }
    }
    setBusy('');
    if (ok) {
      useStore.getState().toast('ok', `AI đã phân tích ${ok} chương. Bấm “Tạo đề xuất” để dùng kết quả.`);
      await useStore.getState().reloadChapter();
    }
  };
  const apply = async () => {
    const sel = shown.filter((r) => checked.has(r.id));
    if (!sel.length) return;
    setBusy('Đang áp dụng…');
    const label = `${KIND_LABEL[kind]}: ${sel.length} đoạn`;
    const r = await run(() => api.apply(sel.map(({ raw, ...p }) => p), label));
    setBusy('');
    if (!r) return;
    const st = useStore.getState();
    st.toast(r.failed ? 'info' : 'ok', `Đã áp dụng ${r.applied} mục${r.failed ? `, ${r.failed} mục bị bỏ vì đoạn đã đổi khác` : ''}. Có thể hoàn tác ở nút Hoàn tác trên đầu trang.`);
    st.setHistory(r.history);
    const done = new Set(sel.map((x) => x.id));
    setRows((rows ?? []).filter((x) => !done.has(x.id)));
    await st.reloadProject();
    await st.reloadChapter();
  };
  const skip = async () => {
    const sel = shown.filter((r) => checked.has(r.id));
    if (!sel.length) return;
    if (!(await run(() => api.skip(sel.map((p) => ({ ch: p.ch, seg: p.seg, key: p.key }))), `Đã ghi nhớ bỏ qua ${sel.length} mục — sẽ không đề xuất lại.`))) return;
    const done = new Set(sel.map((x) => x.id));
    setRows((rows ?? []).filter((x) => !done.has(x.id)));
  };
  const toggle = (id: string) => {
    const n = new Set(checked);
    n.has(id) ? n.delete(id) : n.add(id);
    setChecked(n);
  };
  const nSel = shown.filter((r) => checked.has(r.id)).length;

  return (
    <div className="panel review">
      <div className="tabs">
        {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
          <button key={k} className={kind === k ? 'on' : ''} onClick={() => (setKind(k), setRows(null), setHits(null))}>{KIND_LABEL[k]}</button>
        ))}
      </div>
      <div className="panel-bar wrap">
        {scope.ui}
        <span className="muted small">→ lớp “{target?.name ?? '?'}”</span>
        <span className="grow" />
        {(kind === 'address' || kind === 'third') && (
          <button className="btn sm" onClick={analyze} disabled={!!busy} title="Nhờ AI xác định ai nói với ai và 他 chỉ ai — tăng độ chính xác của đề xuất">AI phân tích</button>
        )}
        {busy.startsWith('AI') && <button className="btn sm" onClick={() => (cancel.current = true)}>Dừng</button>}
        <button className="btn sm primary" onClick={generate} disabled={!!busy}>Tạo đề xuất</button>
      </div>
      {kind === 'replace' && (
        <div className="panel-bar wrap form">
          <input className="grow" placeholder="Tìm…" value={spec.find} onChange={(e) => setSpec({ ...spec, find: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && search()} />
          <input className="grow" placeholder="Thay bằng…" value={spec.replace} onChange={(e) => setSpec({ ...spec, replace: e.target.value })} />
          <button className="btn sm" onClick={search} disabled={!!busy}>Chỉ tìm</button>
          <div className="row wrap opts">
            <label className="chk"><input type="checkbox" checked={spec.wholeWord} onChange={(e) => setSpec({ ...spec, wholeWord: e.target.checked })} /> nguyên từ</label>
            <label className="chk"><input type="checkbox" checked={spec.keepCase} onChange={(e) => setSpec({ ...spec, keepCase: e.target.checked })} /> giữ hoa/thường</label>
            <label className="chk"><input type="checkbox" checked={spec.caseSensitive} onChange={(e) => setSpec({ ...spec, caseSensitive: e.target.checked })} /> phân biệt hoa thường</label>
            <label className="chk"><input type="checkbox" checked={spec.regex} onChange={(e) => setSpec({ ...spec, regex: e.target.checked })} /> regex</label>
            <select value={spec.scope} onChange={(e) => setSpec({ ...spec, scope: e.target.value as ReplaceSpec['scope'] })}>
              <option value="all">Mọi nơi</option>
              <option value="dialogue">Chỉ lời thoại</option>
              <option value="narration">Chỉ lời kể</option>
            </select>
            {spec.scope === 'dialogue' && (
              <>
                <select value={spec.speaker ?? ''} onChange={(e) => setSpec({ ...spec, speaker: e.target.value || undefined })}>
                  <option value="">ai nói cũng được</option>
                  {chars.map((c) => <option key={c.id} value={c.id}>{c.vi} nói</option>)}
                </select>
                <select value={spec.listener ?? ''} onChange={(e) => setSpec({ ...spec, listener: e.target.value || undefined })}>
                  <option value="">với ai cũng được</option>
                  {chars.map((c) => <option key={c.id} value={c.id}>với {c.vi}</option>)}
                </select>
              </>
            )}
            <select
              multiple={false}
              value={searchLayers[0] ?? ''}
              onChange={(e) => setSearchLayers(e.target.value ? [e.target.value] : [])}
              title="Lớp dùng cho “Chỉ tìm”"
            >
              <option value="">tìm ở lớp hiệu đính</option>
              {layers.filter((l) => l.kind === 'text' || l.kind === 'raw').map((l) => <option key={l.id} value={l.id}>tìm ở: {l.name}</option>)}
            </select>
          </div>
        </div>
      )}
      {busy && <div className="busy">{busy}</div>}
      {rows && (
        <div className="panel-bar wrap">
          <b>{shown.length}</b><span className="muted small">đề xuất · đã chọn {nSel}</span>
          <select value={minConf} onChange={(e) => setMinConf(Number(e.target.value))} title="Lọc theo độ tin cậy">
            <option value={1}>mọi độ tin cậy</option>
            <option value={2}>từ vừa trở lên</option>
            <option value={3}>chỉ cao</option>
          </select>
          <input placeholder="Lọc theo nội dung…" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <label className="chk"><input type="checkbox" checked={showRaw} onChange={(e) => setShowRaw(e.target.checked)} /> hiện raw</label>
          <span className="grow" />
          <button className="btn sm" onClick={() => setChecked(new Set([...checked, ...shown.map((r) => r.id)]))}>Chọn hết</button>
          <button className="btn sm" onClick={() => setChecked(new Set())}>Bỏ chọn</button>
          <button className="btn sm" onClick={skip} disabled={!nSel} title="Giữ nguyên các mục đã chọn và không đề xuất lại (ví dụ chỗ trêu ghẹo, diễn vai)">Bỏ qua &amp; ghi nhớ</button>
          <button className="btn sm primary" onClick={apply} disabled={!nSel || !!busy}>Áp dụng {nSel || ''}</button>
        </div>
      )}
      <div className="scroll">
        {!rows && !hits && !busy && (
          <div className="pad muted">
            {kind === 'address' && <p>Dựa trên bảng xưng hô ở khung “Nhân vật & xưng hô” (không gian Từ vựng): tìm các lời thoại mà người nói → người nghe khớp một quy tắc đang bật, rồi đề xuất đổi từ xưng hô. Người nói được nhận diện bằng quy tắc; bấm “AI phân tích” để chính xác hơn, hoặc sửa nhãn người nói ngay ở dòng Trung.</p>}
            {kind === 'third' && <p>Đưa đại từ ngôi ba trong lời kể về đại từ cố định của từng nhân vật. Mức “cao”: đoạn chỉ nhắc một nhân vật; “vừa/thấp”: cần xem lại. Lời thoại không bị đụng tới.</p>}
            {kind === 'replace' && <p>Tìm và thay có điều kiện. Mọi thay đổi đều hiện ở đây để bạn tick chọn trước khi áp dụng.</p>}
            {kind === 'fix' && <p>Sửa tự động các lỗi máy móc: tên riêng mất dấu/mất chữ, ngoặc kép cong, dấu ba chấm, khoảng trắng thừa.</p>}
          </div>
        )}
        {rows && !shown.length && <div className="pad muted">Không có đề xuất nào trong phạm vi này.</div>}
        {rows &&
          shown.slice(0, limit).map((r) => (
            <div key={r.id} className={`prop${checked.has(r.id) ? ' on' : ''}`}>
              <input type="checkbox" checked={checked.has(r.id)} onChange={() => toggle(r.id)} />
              <div className="prop-body" onClick={() => useStore.getState().openChapter(r.ch, r.seg)} title="Bấm để mở đoạn này">
                <div className="prop-head">
                  <span className="loc">ch.{r.ch} · đ.{r.seg + 1}</span>
                  <span className="rule">{r.rule}</span>
                  <span className={`badge conf${r.conf}`}>{CONF[r.conf]}</span>
                  {r.info && <span className="muted small">{r.info}</span>}
                </div>
                <Diff before={r.before} edits={r.edits} />
                {showRaw && <div className="prop-raw zh">{r.raw.length > 160 ? r.raw.slice(0, 160) + '…' : r.raw}</div>}
              </div>
            </div>
          ))}
        {rows && shown.length > limit && (
          <button className="btn more" onClick={() => setLimit(limit + 300)}>Hiện thêm ({shown.length - limit} mục nữa)</button>
        )}
        {hits && (
          <>
            <div className="pad muted small">{hits.length} kết quả</div>
            {hits.map((h, i) => (
              <div key={i} className="prop hit" onClick={() => useStore.getState().openChapter(h.ch, h.seg)}>
                <div className="prop-body">
                  <span className="loc">ch.{h.ch} · đ.{h.seg + 1}</span>{' '}
                  <span className={h.layer === 'raw' ? 'zh' : ''}>
                    {h.snippet.slice(0, h.off)}
                    <mark>{h.snippet.slice(h.off, h.off + (h.e - h.s))}</mark>
                    {h.snippet.slice(h.off + (h.e - h.s))}
                  </span>
                </div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}
