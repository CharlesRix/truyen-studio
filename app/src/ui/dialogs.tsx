// Ngăn trượt dùng chung, vùng thả file, nhập dữ liệu, xuất file.
import { CircleQuestionMark, FileUp, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { LANG_INFO, LANGS, type Lang } from '../core/lang/lang';
import type { LayerDef } from '../core/types';
import { api, type ProjectPayload, type Upload } from './api';
import { DOC_ACCEPT, filesFromDrop, fmtBytes, pickFiles, saveFile } from './files';
import { lastChapter, run, useStore } from './store';

/** help = mục trong ngăn Hướng dẫn nói về ngăn này. */
export function Modal({ title, onClose, children, wide, help }: { title: string; onClose?: () => void; children: React.ReactNode; wide?: boolean; help?: string }) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-label={title}>
        <div className="modal-head">
          <h3 className="grow">{title}</h3>
          {help && <button className="icon-btn" onClick={() => useStore.getState().openGuide(help)} title="Hướng dẫn phần này" aria-label="Hướng dẫn phần này"><CircleQuestionMark size={20} /></button>}
          {onClose && <button className="icon-btn" onClick={onClose} aria-label="Đóng"><X size={20} /></button>}
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/** Vùng kéo thả file/thư mục, kèm nút chọn file, chọn thư mục. */
export function DropZone({ onFiles, accept, hint, busy, folder = true, multiple = true }: { onFiles: (files: Upload[]) => void; accept?: string; hint: string; busy?: boolean; folder?: boolean; multiple?: boolean }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={`drop${over ? ' over' : ''}${busy ? ' busy' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        setOver(false);
        if (busy) return;
        const files = await filesFromDrop(e.dataTransfer);
        if (files.length) onFiles(files);
      }}
    >
      <FileUp size={24} className="drop-ico" />
      <div className="drop-text">{hint}</div>
      <div className="row center">
        <button className="btn sm" disabled={busy} onClick={async () => { const f = await pickFiles({ multiple, accept }); if (f.length) onFiles(f); }}>Chọn file…</button>
        {folder && <button className="btn sm" disabled={busy} onClick={async () => { const f = await pickFiles({ directory: true }); if (f.length) onFiles(f); }}>Chọn thư mục…</button>}
      </div>
    </div>
  );
}

export async function enterProject(p: ProjectPayload) {
  const st = useStore.getState();
  st.setProject(p);
  st.setDialog(null);
  await st.refreshApp();
  const last = lastChapter(p.dir);
  const first = p.project.chapters.find((c) => c.id === last) ?? p.project.chapters[0];
  if (first) await st.openChapter(first.id);
}

const isProjectUpload = (files: Upload[]) => (files.length === 1 && /\.qtpkg$/i.test(files[0].name)) || files.some((f) => /(^|[\\/])project\.json$/.test(f.name));
const DOC = (n: string) => /\.(txt|docx?|md|zip)$/i.test(n);

/** Thả file truyện vào là có ngay một truyện mới: đặt tên theo file, nhập raw, mở chương đầu. */
export async function quickStart(files: Upload[]): Promise<void> {
  const st = useStore.getState();
  if (isProjectUpload(files)) {
    const p = await run(() => api.importProject(files), (r) => `Đã nạp truyện “${r.project.name}” (${r.project.chapters.length} chương).`);
    if (p) await enterProject(p);
    return;
  }
  const docs = files.filter((f) => DOC(f.name));
  if (!docs.length) return st.toast('err', 'Không có file .txt, .docx, .doc, .md hay .zip nào trong phần vừa chọn.');
  const first = docs[0].name.replace(/\\/g, '/');
  const guess = (first.includes('/') ? first.split('/')[0] : first.split('/').pop()!.replace(/\.[^.]+$/, '')).replace(/[_-]+/g, ' ').trim();
  const p = await run(() => api.create(guess || 'Truyện mới'));
  if (!p) return;
  const r = await run(() => api.importRaw(docs, docs.length > 1 ? 'file' : 'auto'), (x) => `Đã nhập ${x.chapters.length} chương.`);
  await enterProject(r ? { ...p, project: r.project } : p);
  if (r?.notes.length) st.toast('info', r.notes.slice(0, 3).join(' · '));
}

export function ImportDialog() {
  const proj = useStore((s) => s.proj)!;
  const chapterId = useStore((s) => s.chapterId);
  const close = () => useStore.getState().setDialog(null);
  const [mode, setMode] = useState<'auto' | 'file'>('auto');
  const [lang, setLang] = useState<Lang | ''>('');
  const cur: Lang = proj.project.settings.lang ?? (lang || 'zh');
  const textLayers = proj.project.layers.filter((l) => l.kind === 'text');
  const [layer, setLayer] = useState(textLayers.find((l) => l.role === 'tho')?.id ?? textLayers[0]?.id ?? '');
  const [newName, setNewName] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const st = useStore.getState();
  const curTitle = proj.project.chapters.find((c) => c.id === chapterId)?.title;

  const addLayer = async () => {
    const id = 'l' + Date.now().toString(36);
    const layers: LayerDef[] = [...proj.project.layers, { id, name: newName.trim(), kind: 'text', role: 'ref' }];
    const r = await run(() => api.saveProjectSettings({ layers }), `Đã thêm lớp “${newName.trim()}”.`);
    if (r) {
      st.patchProject({ project: r.project });
      setLayer(id);
      setNewName('');
    }
  };
  const done = async (r: { chapters: number[]; notes: string[]; project: typeof proj.project; history?: ProjectPayload['history'] } | undefined, what: string) => {
    setBusy(false);
    if (!r) return;
    st.patchProject(r.history ? { project: r.project, history: r.history } : { project: r.project });
    setLog([`${what}: ${r.chapters.length} chương.`, ...r.notes.slice(0, 200), ...(r.notes.length > 200 ? [`… và ${r.notes.length - 200} ghi chú khác`] : [])]);
    await st.refreshApp();
    if (useStore.getState().chapterId === null && r.project.chapters[0]) await st.openChapter(r.project.chapters[0].id);
    else await st.reloadChapter();
  };
  const importRaw = async (files: Upload[]) => {
    // Nhiều file rời thường là mỗi file một chương.
    const m = mode === 'auto' && files.filter((f) => !/\.zip$/i.test(f.name)).length > 3 ? 'file' : mode;
    setBusy(true);
    await done(await run(() => api.importRaw(files, m, lang || undefined)), 'Đã nhập raw');
  };
  const importLayer = async (files: Upload[]) => {
    setBusy(true);
    await done(await run(() => api.importLayer(files, layer, chapterId ?? undefined)), 'Đã nhập bản dịch');
  };

  return (
    <Modal title="Nhập dữ liệu" onClose={close} wide help="nhap">
      <h4>1. Truyện gốc (raw)</h4>
      <div className="row">
        <select value={mode} onChange={(e) => setMode(e.target.value as 'auto' | 'file')}>
          <option value="auto">Tự nhận: một file lớn thì tách theo dòng tiêu đề chương (第…章, Chapter…, …화), nhiều file thì mỗi file một chương</option>
          <option value="file">Mỗi file là một chương (số chương lấy từ tên file)</option>
        </select>
        {proj.project.chapters.length ? (
          <span className="muted small">Truyện {LANG_INFO[cur].name} (đổi ở Cài đặt → Truyện này)</span>
        ) : (
          <select value={lang} onChange={(e) => setLang(e.target.value as Lang | '')} title="Ngôn ngữ gốc của truyện">
            <option value="">Ngôn ngữ: tự nhận</option>
            {LANGS.map((l) => <option key={l} value={l}>Ngôn ngữ: {LANG_INFO[l].name}</option>)}
          </select>
        )}
      </div>
      <DropZone busy={busy} accept={DOC_ACCEPT} onFiles={importRaw} hint="Thả file .txt / .docx / .doc / .md, cả thư mục, hoặc một file .zip chứa các chương. Mã GBK, GB18030, Big5, EUC-KR, UTF-16 được tự nhận. Truyện vài nghìn chương vẫn nhập được: file được đọc lần lượt." />

      <h4>2. Bản dịch có sẵn → một lớp</h4>
      <p className="muted small">Thả thư mục hoặc file .zip (mỗi file một chương, ghép theo số trong tên file như chuong_012.txt); hoặc thả đúng một file để nhập vào chương đang mở{curTitle ? ` (${curTitle})` : ''}. Đoạn được tự căn với raw; thao tác này hoàn tác được.</p>
      <div className="row">
        <select value={layer} onChange={(e) => setLayer(e.target.value)}>
          {textLayers.map((l) => <option key={l.id} value={l.id}>Nhập vào lớp: {l.name}</option>)}
        </select>
        <span className="grow" />
        <input placeholder="Tên lớp mới" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <button className="btn" disabled={!newName.trim()} onClick={addLayer}>+ Thêm lớp</button>
      </div>
      <DropZone busy={busy || !layer || !proj.project.chapters.length} accept={DOC_ACCEPT} onFiles={importLayer} hint={proj.project.chapters.length ? 'Thả thư mục / file .zip / file bản dịch vào đây' : 'Hãy nhập raw trước'} />

      <h4>3. Tạo bản nháp từ {LANG_INFO[cur].dict}</h4>
      <p className="muted small">Lưu kết quả ghép nghĩa theo từ điển thành văn bản ở lớp đã chọn phía trên, cho những chương lớp đó còn trống — để có nền mà hiệu đính.{cur !== 'zh' && ' Với tiếng Anh, tiếng Hàn, bản nháp này chỉ giúp đọc hiểu, còn thô hơn VietPhrase của tiếng Trung.'}</p>
      <div className="row">
        <button
          data-guide="fill-vp"
          className="btn"
          disabled={busy || !layer || !proj.project.chapters.length}
          onClick={async () => {
            setBusy(true);
            const r = await run(() => api.copyLayer({ from: 'vp', to: layer }));
            setBusy(false);
            if (r) {
              st.patchProject({ project: r.project, history: r.history });
              setLog([`Đã điền bản nháp cho ${r.copied} chương.`]);
              await st.reloadChapter();
            }
          }}
        >
          Điền {cur === 'zh' ? 'VietPhrase' : 'bản nháp'} vào lớp “{textLayers.find((l) => l.id === layer)?.name}”
        </button>
        <span className="grow" />
        <button className="btn" onClick={() => st.openTables('names')}>Nhập bảng tên / nhân vật từ Excel, CSV…</button>
      </div>
      {!!log.length && (
        <div className="log">
          {log.map((l, i) => <div key={i}>{l}</div>)}
        </div>
      )}
    </Modal>
  );
}

const FORMATS = [
  ['docx', 'Word (.docx)'],
  ['html', 'HTML một file'],
  ['xlsx', 'Excel (.xlsx)'],
  ['txt', 'TXT theo lớp + từ điển (.zip)'],
  ['md', 'Markdown một file'],
  ['qtpkg', 'Gói truyện (.qtpkg)'],
] as const;

export function ExportDialog() {
  const proj = useStore((s) => s.proj)!;
  const chapterId = useStore((s) => s.chapterId);
  const close = () => useStore.getState().setDialog(null);
  const [format, setFormat] = useState<string>('docx');
  const [scope, setScope] = useState<'all' | 'cur' | 'range'>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const target = proj.project.settings.targetLayer;
  const tho = proj.project.layers.find((l) => l.role === 'tho')?.id;
  const [layers, setLayers] = useState<string[]>(['raw', ...(tho ? [tho] : []), target].filter((v, i, a) => a.indexOf(v) === i));
  const [mode, setMode] = useState<'parallel' | 'clean'>('parallel');
  const [glossary, setGlossary] = useState(true);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState('');

  const ids = (): number[] | undefined => {
    const all = proj.project.chapters.map((c) => c.id);
    if (scope === 'all') return undefined;
    if (scope === 'cur') return chapterId !== null ? [chapterId] : undefined;
    const a = Number(from) || all[0];
    const b = Number(to) || all[all.length - 1];
    return all.filter((id) => id >= Math.min(a, b) && id <= Math.max(a, b));
  };
  const count = ids()?.length ?? proj.project.chapters.length;
  const heavy = count > 300 && (format === 'docx' || format === 'xlsx' || format === 'html');
  const go = async () => {
    setBusy(true);
    setLast('');
    const r = await run(() => api.export({ format, chapters: ids(), layers: mode === 'clean' ? [layers.find((l) => l !== 'raw') ?? target] : layers, mode, glossary }));
    setBusy(false);
    if (r) {
      saveFile(r.file);
      setLast(`${r.file.name} (${fmtBytes(r.file.data.length)})`);
    }
  };
  const move = (id: string, d: number) => {
    const i = layers.indexOf(id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= layers.length) return;
    const n = layers.slice();
    [n[i], n[j]] = [n[j], n[i]];
    setLayers(n);
  };

  return (
    <Modal title="Xuất file" onClose={close} wide help="xuat">
      <div className="grid2">
        <label className="field">
          <span>Định dạng</span>
          <select value={format} onChange={(e) => setFormat(e.target.value)}>
            {FORMATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        {format !== 'qtpkg' && (
          <label className="field">
            <span>Phạm vi ({count.toLocaleString('vi')} chương)</span>
            <div className="row">
              <select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
                <option value="all">Toàn truyện</option>
                <option value="cur">Chương hiện tại</option>
                <option value="range">Khoảng chương</option>
              </select>
              {scope === 'range' && (
                <>
                  <input type="number" className="num" placeholder="từ" value={from} onChange={(e) => setFrom(e.target.value)} />
                  <input type="number" className="num" placeholder="đến" value={to} onChange={(e) => setTo(e.target.value)} />
                </>
              )}
            </div>
          </label>
        )}
      </div>
      {format !== 'qtpkg' && (
        <>
          {format !== 'txt' && format !== 'xlsx' && (
            <label className="field">
              <span>Kiểu trình bày</span>
              <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                <option value="parallel">Song song: mỗi lớp một cột, mỗi đoạn một dòng</option>
                <option value="clean">Bản đọc: chỉ một lớp, liền mạch</option>
              </select>
            </label>
          )}
          <div className="field">
            <span>Các lớp (thứ tự cột){mode === 'clean' && format !== 'txt' && format !== 'xlsx' ? ' — bản đọc dùng lớp không phải raw đứng đầu' : ''}</span>
            <div className="layer-pick">
              {proj.project.layers.map((l) => {
                const on = layers.includes(l.id);
                return (
                  <div key={l.id} className={`layer-opt${on ? ' on' : ''}`}>
                    <label className="chk">
                      <input type="checkbox" checked={on} onChange={() => setLayers(on ? layers.filter((x) => x !== l.id) : [...layers, l.id])} /> {l.name}
                    </label>
                    {on && (
                      <span>
                        <span className="muted small">cột {layers.indexOf(l.id) + 1}</span>
                        <button className="link" onClick={() => move(l.id, -1)} title="Đưa lên trước">←</button>
                        <button className="link" onClick={() => move(l.id, 1)} title="Đưa ra sau">→</button>
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <label className="chk"><input type="checkbox" checked={glossary} onChange={(e) => setGlossary(e.target.checked)} /> Kèm từ điển: nhân vật, xưng hô, tên riêng, sổ tay</label>
          {heavy && <p className="muted small">Xuất {count.toLocaleString('vi')} chương thành một file {format.toUpperCase()} sẽ nặng và chậm — nên chia theo khoảng chương, hoặc dùng TXT / Markdown / gói .qtpkg cho cả truyện.</p>}
        </>
      )}
      {format === 'qtpkg' && <p className="muted">Gói toàn bộ truyện (mọi lớp, nhân vật, xưng hô, từ điển, sổ tay của truyện) thành một file duy nhất để sao lưu hoặc chuyển sang máy/trình duyệt khác. Mở lại bằng cách thả file vào trang Tủ truyện.</p>}
      <div className="row end">
        {busy && <span className="muted">Đang xuất…</span>}
        {last && <span className="muted small">Đã tải xuống: {last}</span>}
        <button className="btn primary" disabled={busy || (format !== 'qtpkg' && !layers.length)} onClick={go}>Xuất và tải xuống</button>
      </div>
    </Modal>
  );
}
