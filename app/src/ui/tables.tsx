// Nhập bảng tên, nhân vật, xưng hô, sổ tay từ Excel / CSV / dán từ bảng tính — có xem trước.
import { useEffect, useState } from 'react';
import { defaultColumns, guessColumns, type MergeMode, type TableKind } from '../core/tables/tables';
import { api, type NoteScope, type TablePick, type TableResult, type TablesPreview, type Upload } from './api';
import { DropZone, Modal } from './dialogs';
import { saveFile } from './files';
import { lastNoteScope, run, useStore } from './store';

interface Pick extends TablePick {
  on: boolean;
}

const colName = (i: number) => {
  let s = '';
  for (let n = i; n >= 0; n = Math.floor(n / 26) - 1) s = String.fromCharCode(65 + (n % 26)) + s;
  return s;
};

export function TablesDialog() {
  const proj = useStore((s) => s.proj);
  const hint = useStore((s) => s.tablesHint);
  const st = useStore.getState();
  const close = () => st.setDialog(null);
  const [pre, setPre] = useState<TablesPreview | null>(null);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [mode, setMode] = useState<MergeMode>('merge');
  const [noteScope, setNoteScope] = useState<NoteScope>(proj ? lastNoteScope() : 'global');
  const [charNames, setCharNames] = useState(true);
  const [results, setResults] = useState<TableResult[]>([]);
  const [paste, setPaste] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async (b: { file?: Upload; text?: string }) => {
    setBusy(true);
    const r = await run(() => api.parseTables(b));
    setBusy(false);
    if (!r) return;
    setPre(r);
    setPicks(
      r.sheets.map((s) => {
        // Một bảng đơn lẻ (CSV, dán) thì theo loại người dùng vừa bấm nhập.
        const kind: TableKind = !s.fixed && r.sheets.length === 1 && hint === 'chars' && s.kind === 'names' ? 'chars' : !s.fixed && r.sheets.length === 1 && hint === 'notes' && s.kind === 'names' && s.width > 2 ? 'notes' : s.kind;
        const cols = kind === s.kind ? s.cols : s.header ? guessColumns(kind, s.first) : defaultColumns(kind, s.width);
        return { sheet: s.index, kind, header: s.header, cols, on: true };
      }),
    );
  };

  const active = picks.filter((p) => p.on);
  const key = JSON.stringify([pre?.token, active, mode, noteScope, charNames]);
  useEffect(() => {
    if (!pre || !active.length) return setResults([]);
    let alive = true;
    const t = setTimeout(() => {
      api
        .applyTables({ token: pre.token, picks: active, mode, noteScope, charNames, dry: true })
        .then((r) => alive && setResults(r.results))
        .catch((e) => alive && st.toast('err', (e as Error).message));
    }, 150);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const upd = (sheet: number, p: Partial<Pick>) => setPicks(picks.map((x) => (x.sheet === sheet ? { ...x, ...p } : x)));
  const setKind = (sheet: number, kind: TableKind) => {
    const s = pre!.sheets[sheet];
    const cur = picks.find((x) => x.sheet === sheet)!;
    upd(sheet, { kind, cols: cur.header ? guessColumns(kind, s.first) : defaultColumns(kind, s.width) });
  };
  const setHeader = (sheet: number, header: boolean) => {
    const s = pre!.sheets[sheet];
    const cur = picks.find((x) => x.sheet === sheet)!;
    upd(sheet, { header, cols: header ? guessColumns(cur.kind, s.first) : defaultColumns(cur.kind, s.width) });
  };
  const apply = async () => {
    if (!pre) return;
    if (mode === 'replace' && !confirm('Thay toàn bộ: các mục đang có mà không nằm trong bảng sẽ bị xoá. Tiếp tục?')) return;
    setBusy(true);
    const r = await run(
      () => api.applyTables({ token: pre.token, picks: active, mode, noteScope, charNames }),
      (x) => 'Đã nhập: ' + x.results.map((t) => `${pre.kinds[t.kind]} +${t.stat.added} mới, ${t.stat.updated} cập nhật`).join(' · '),
    );
    setBusy(false);
    if (!r) return;
    if (r.payload) st.patchProject(r.payload);
    else if (r.notebook) st.patchProject({ notebook: r.notebook });
    await st.reloadChapter();
    close();
  };
  const template = async (format: 'xlsx' | 'csv', what: 'all' | 'names' | 'chars' = 'all') => {
    const r = await run(() => api.exportTables(what, format));
    if (r) saveFile(r.file);
  };
  const missing = (p: Pick) => pre!.fields[p.kind].filter((f) => f.required && (p.cols[f.key] ?? -1) < 0).map((f) => f.label);
  const blocked = active.some((p) => missing(p).length);
  const needProject = !proj && active.some((p) => p.kind !== 'notes' || noteScope === 'project');

  return (
    <Modal title="Nhập bảng từ Excel / CSV" onClose={close} wide help="nhap-bang">
      {!pre && (
        <>
          <p className="muted small">
            Soạn bảng tên, nhân vật, xưng hô hay sổ tay trong Excel hoặc Google Sheets rồi đưa vào đây. Một file Excel có thể chứa nhiều sheet (Tên riêng, Nhân vật, Xưng hô, Sổ tay…) — app tự nhận loại theo tên sheet và tiêu đề cột, bạn xem trước rồi mới áp dụng.
          </p>
          <DropZone busy={busy} folder={false} multiple={false} accept=".xlsx,.csv,.tsv,.txt,.json" hint="Thả file .xlsx / .csv / .tsv / .json (hoặc file .txt kiểu QT “cụm gốc=tiếng Việt”) vào đây" onFiles={(f) => load({ file: f[0] })} />
          <label className="field">
            <span>Hoặc dán thẳng các ô vừa chép từ Excel / Google Sheets</span>
            <textarea rows={5} className="mono" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Tên Việt\tTrong raw\tVai\tNgôi ba\nThẩm Từ Thu\t沈辞秋，阿辞\tthụ\ty'} />
          </label>
          <div className="row">
            {proj && (
              <>
                <button data-guide="table-template" className="btn" onClick={() => template('xlsx')} title="File Excel gồm các sheet với dữ liệu hiện có — điền thêm rồi nhập lại">Tải bảng hiện có / file mẫu (.xlsx)</button>
                <button className="btn sm" onClick={() => template('csv', 'names')}>Tên riêng .csv</button>
                <button className="btn sm" onClick={() => template('csv', 'chars')}>Nhân vật .csv</button>
              </>
            )}
            <span className="grow" />
            <button className="btn primary" disabled={busy || !paste.trim()} onClick={() => load({ text: paste })}>Xem trước phần đã dán</button>
          </div>
        </>
      )}
      {pre && (
        <>
          <div className="row wrap">
            <label className="field inline">
              <span>Cách gộp</span>
              <select value={mode} onChange={(e) => setMode(e.target.value as MergeMode)}>
                <option value="merge">Thêm mục mới và cập nhật mục đã có</option>
                <option value="add">Chỉ thêm mục mới, không đụng mục đã có</option>
                <option value="replace">Thay toàn bộ bằng bảng này</option>
              </select>
            </label>
            {active.some((p) => p.kind === 'notes') && (
              <label className="field inline">
                <span>Sổ tay lưu vào</span>
                <select value={noteScope} onChange={(e) => setNoteScope(e.target.value as NoteScope)}>
                  {proj && <option value="project">Chỉ truyện này</option>}
                  <option value="global">Dùng chung mọi truyện</option>
                </select>
              </label>
            )}
            {active.some((p) => p.kind === 'chars') && (
              <label className="chk"><input type="checkbox" checked={charNames} onChange={(e) => setCharNames(e.target.checked)} /> Thêm tên nhân vật vào Names của truyện</label>
            )}
          </div>
          {pre.sheets.map((s) => {
            const p = picks.find((x) => x.sheet === s.index)!;
            const res = results.find((r) => r.sheet === s.index);
            const miss = p.on ? missing(p) : [];
            const rows = (p.header ? s.sample.slice(1) : s.sample).slice(0, 4);
            return (
              <div key={s.index} className={`rule-card${p.on ? '' : ' off'}`}>
                <div className="row wrap">
                  <label className="chk"><input type="checkbox" checked={p.on} onChange={(e) => upd(s.index, { on: e.target.checked })} /> <b>{s.name}</b></label>
                  <span className="muted small">{(s.total - (p.header ? 1 : 0)).toLocaleString('vi')} dòng</span>
                  <span className="grow" />
                  <select value={p.kind} disabled={s.fixed || !p.on} onChange={(e) => setKind(s.index, e.target.value as TableKind)}>
                    {(Object.keys(pre.kinds) as TableKind[]).map((k) => <option key={k} value={k}>{pre.kinds[k]}</option>)}
                  </select>
                  {!s.fixed && <label className="chk"><input type="checkbox" checked={p.header} disabled={!p.on} onChange={(e) => setHeader(s.index, e.target.checked)} /> dòng đầu là tiêu đề</label>}
                </div>
                {p.on && !s.fixed && (
                  <div className="map-grid">
                    {pre.fields[p.kind].map((f) => (
                      <label key={f.key} className="field inline">
                        <span>{f.label}{f.required ? ' *' : ''}</span>
                        <select value={p.cols[f.key] ?? -1} onChange={(e) => upd(s.index, { cols: { ...p.cols, [f.key]: Number(e.target.value) } })}>
                          <option value={-1}>— không có —</option>
                          {Array.from({ length: s.width }, (_, i) => (
                            <option key={i} value={i}>{colName(i)}{p.header && s.first[i] ? `: ${s.first[i]}` : s.sample[0]?.[i] ? ` (${s.sample[0][i].slice(0, 12)})` : ''}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                )}
                {p.on && (
                  <div className="tbl-wrap">
                    <table className="tbl small">
                      {p.header && <thead><tr>{s.first.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>}
                      <tbody>
                        {rows.map((r, n) => <tr key={n}>{Array.from({ length: s.width }, (_, i) => <td key={i}>{(r[i] ?? '').slice(0, 60)}</td>)}</tr>)}
                      </tbody>
                    </table>
                  </div>
                )}
                {p.on && !!miss.length && <div className="log err">Chưa chọn cột cho: {miss.join(', ')}.</div>}
                {p.on && res && !miss.length && (
                  <div className="small">
                    <span className="badge ok">{res.stat.added} mới</span> <span className="badge">{res.stat.updated} cập nhật</span> <span className="badge">{res.stat.same} giữ nguyên</span>
                    {res.warnings.slice(0, 5).map((w, i) => <div key={i} className="muted">{w}</div>)}
                    {res.warnings.length > 5 && <div className="muted">… và {res.warnings.length - 5} cảnh báo khác</div>}
                  </div>
                )}
              </div>
            );
          })}
          {needProject && <div className="log err">Cần mở một truyện trước khi nhập bảng tên, nhân vật hoặc sổ tay của truyện.</div>}
          <div className="row end">
            <button className="btn" onClick={() => (setPre(null), setResults([]))}>← Chọn file khác</button>
            <button className="btn primary" disabled={busy || !active.length || blocked || needProject} onClick={apply}>Áp dụng</button>
          </div>
        </>
      )}
    </Modal>
  );
}
