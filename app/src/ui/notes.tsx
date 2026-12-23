// Sổ tay từ điển cá nhân: ghi chú nghĩa, nơi nhắc tới; lưu cho riêng một truyện hoặc dùng chung mọi truyện.
import { X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { NOTE_KINDS, type GlossaryEntry, type NoteRef } from '../core/types';
import { api, type NoteScope, type Occurrence, type ScopedNote } from './api';
import { Modal } from './dialogs';
import { saveFile } from './files';
import { lastNoteScope, rememberNoteScope, run, useStore } from './store';

const SCOPE_LABEL: Record<NoteScope, string> = { project: 'truyện này', global: 'dùng chung' };

export function refLabel(r: NoteRef): string {
  return (r.title ? r.title + ' · ' : '') + 'ch. ' + r.ch + (r.seg !== undefined ? ' ¶' + (r.seg + 1) : '');
}

/** Nhảy tới chỗ được nhắc (chỉ khi vị trí thuộc truyện đang mở). */
export function jumpTo(r: { ch: number; seg?: number; project?: string }) {
  const st = useStore.getState();
  if (!st.proj) return;
  if (r.project && r.project !== st.proj.dir) return st.toast('info', 'Vị trí này thuộc một truyện khác.');
  if (!st.proj.project.chapters.some((c) => c.id === r.ch)) return st.toast('info', `Truyện đang mở không có chương ${r.ch}.`);
  if (st.chapterId === r.ch) st.setSeg(r.seg ?? 0, 'nav:' + Date.now());
  else void st.openChapter(r.ch, r.seg ?? 0);
}

/** Vị trí đang đứng trong truyện, để gắn vào mục sổ tay. */
export function currentRef(scope: NoteScope): NoteRef | null {
  const st = useStore.getState();
  if (!st.proj || st.chapterId === null) return null;
  const quote = st.chapter?.segs[st.seg]?.raw.slice(0, 60);
  return { ch: st.chapterId, seg: st.seg, ...(quote ? { quote } : {}), ...(scope === 'global' ? { title: st.proj.project.name, project: st.proj.dir } : {}) };
}

const sameRef = (a: NoteRef, b: NoteRef) => a.ch === b.ch && a.seg === b.seg && (a.project ?? '') === (b.project ?? '');

async function persist(scope: NoteScope, entry: GlossaryEntry, from?: NoteScope, ok?: string) {
  const st = useStore.getState();
  const r = await run(() => api.saveNote(scope, entry, from), ok);
  if (!r) return null;
  st.patchProject({ glossary: r.glossary, notebook: r.notebook });
  if (entry.use || from) await st.reloadChapter();
  return r.entry;
}

export function NoteDialog() {
  const draft = useStore((s) => s.note)!;
  const hasProject = useStore((s) => !!s.proj);
  const [e, setE] = useState<GlossaryEntry>(draft.entry);
  const [scope, setScope] = useState<NoteScope>(hasProject ? draft.scope : 'global');
  const [tags, setTags] = useState((draft.entry.tags ?? []).join(', '));
  const close = () => useStore.getState().editNote(null);
  const refs = e.refs ?? (e.chapter ? [{ ch: e.chapter }] : []);
  const set = (p: Partial<GlossaryEntry>) => setE({ ...e, ...p });
  const addHere = () => {
    const r = currentRef(scope);
    if (r && !refs.some((x) => sameRef(x, r))) set({ refs: [...refs, r] });
  };
  const save = async () => {
    const entry: GlossaryEntry = { ...e, refs, tags: tags.split(/[,，;]/).map((t) => t.trim()).filter(Boolean) };
    delete entry.chapter;
    // Mục chuyển sang sổ tay chung cần mang theo tên truyện để sau này còn biết nhắc tới ở đâu.
    if (scope === 'global') {
      const st = useStore.getState();
      entry.refs = refs.map((r) => (r.title || !st.proj ? r : { ...r, title: st.proj.project.name, project: st.proj.dir }));
    }
    rememberNoteScope(scope);
    if (await persist(scope, entry, draft.from, `Đã lưu “${entry.source}” vào sổ tay (${SCOPE_LABEL[scope]}).`)) close();
  };
  return (
    <Modal title={draft.from ? 'Sửa mục sổ tay' : 'Thêm vào sổ tay'} onClose={close} wide>
      <div className="grid2">
        <label className="field"><span>Cụm gốc (trong raw, hoặc từ cần ghi nhớ)</span><input className="zh" autoFocus={!e.source} value={e.source} onChange={(ev) => set({ source: ev.target.value })} /></label>
        <label className="field"><span>Cách dịch / giữ lại trong bản Việt</span><input autoFocus={!!e.source} value={e.retained} onChange={(ev) => set({ retained: ev.target.value })} /></label>
        <label className="field"><span>Âm Hán Việt / phiên âm</span><input value={e.hv ?? ''} onChange={(ev) => set({ hv: ev.target.value })} placeholder="tự điền khi lưu nếu để trống" /></label>
        <label className="field">
          <span>Loại</span>
          <input value={e.kind ?? ''} onChange={(ev) => set({ kind: ev.target.value })} list="note-kinds" placeholder="nhân vật, địa danh, công pháp…" />
          <datalist id="note-kinds">{NOTE_KINDS.map((k) => <option key={k} value={k} />)}</datalist>
        </label>
      </div>
      <label className="field"><span>Nghĩa là gì</span><textarea rows={2} value={e.meaning ?? ''} onChange={(ev) => set({ meaning: ev.target.value })} /></label>
      <label className="field"><span>Trong truyện (ai/cái gì, liên quan tới đâu)</span><textarea rows={2} value={e.context ?? ''} onChange={(ev) => set({ context: ev.target.value })} /></label>
      <label className="field"><span>Ghi chú riêng</span><textarea rows={2} value={e.note ?? ''} onChange={(ev) => set({ note: ev.target.value })} /></label>
      <div className="grid2">
        <label className="field"><span>Thẻ (cách nhau bằng dấu phẩy)</span><input value={tags} onChange={(ev) => setTags(ev.target.value)} placeholder="quyển 2, cần soát" /></label>
        <label className="field">
          <span>Dùng khi dịch máy</span>
          <select value={e.use ?? ''} onChange={(ev) => set({ use: ev.target.value as GlossaryEntry['use'] })}>
            <option value="">Không — chỉ để tra cứu</option>
            <option value="name">Như tên riêng (Name) — luôn dịch theo cách này</option>
            <option value="vp">Như cụm từ (VietPhrase)</option>
          </select>
        </label>
      </div>
      <div className="field">
        <span>Được nhắc tới ở</span>
        <div className="chips">
          {refs.map((r, i) => (
            <span key={i} className="chip">
              <button className="link" title={r.quote} onClick={() => jumpTo(r)}>{refLabel(r)}</button>
              <button className="link danger" aria-label="Bỏ vị trí này" onClick={() => set({ refs: refs.filter((_, n) => n !== i) })}><X size={14} /></button>
            </span>
          ))}
          {hasProject && <button className="btn sm" onClick={addHere}>＋ đoạn đang mở</button>}
          {!refs.length && <span className="muted small">chưa ghi vị trí nào</span>}
        </div>
      </div>
      <div className="field">
        <span>Lưu vào</span>
        <div className="row">
          <label className="chk"><input type="radio" checked={scope === 'project'} disabled={!hasProject} onChange={() => setScope('project')} /> Chỉ truyện này (đi theo gói .qtpkg của truyện)</label>
          <label className="chk"><input type="radio" checked={scope === 'global'} onChange={() => setScope('global')} /> Dùng chung cho mọi truyện của tôi</label>
        </div>
      </div>
      <div className="row end">
        <button className="btn" onClick={close}>Huỷ</button>
        <button className="btn primary" disabled={!e.source.trim()} onClick={save}>Lưu</button>
      </div>
    </Modal>
  );
}

export function newNote(source = '', retained = '', extra: Partial<GlossaryEntry> = {}) {
  const scope = useStore.getState().proj ? lastNoteScope() : 'global';
  const here = currentRef(scope);
  useStore.getState().editNote({ scope, entry: { id: '', source, retained, refs: here ? [here] : [], ...extra } });
}

function Item({ g }: { g: ScopedNote }) {
  const hasProject = useStore((s) => !!s.proj);
  const [occ, setOcc] = useState<{ total: number; chapters: Occurrence[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const st = useStore.getState();
  const refs = g.refs?.length ? g.refs : g.chapter ? [{ ch: g.chapter }] : [];
  const { scope, ...entry } = g;
  const find = async () => {
    setBusy(true);
    const r = await run(() => api.occurrences([g.source, g.retained].filter((t) => t && t.length >= 2)));
    setBusy(false);
    if (r) setOcc(r);
  };
  const keepChapters = async () => {
    if (!occ) return;
    const proj = st.proj!;
    const add: NoteRef[] = occ.chapters.map((c) => ({ ch: c.ch, seg: c.seg, quote: c.snippet, ...(scope === 'global' ? { title: proj.project.name, project: proj.dir } : {}) }));
    const merged = [...refs, ...add.filter((a) => !refs.some((r) => r.ch === a.ch && (r.project ?? '') === (a.project ?? '')))];
    await persist(scope, { ...entry, refs: merged, chapter: undefined }, scope, `Đã ghi ${occ.chapters.length} chương vào mục “${g.source}”.`);
  };
  const remove = async () => {
    if (!confirm(`Xoá mục “${g.source}” khỏi sổ tay?`)) return;
    const r = await run(() => api.removeNotes(scope, [g.id]));
    if (r) {
      st.patchProject({ glossary: r.glossary, notebook: r.notebook });
      if (g.use) await st.reloadChapter();
    }
  };
  const move = () => {
    const to: NoteScope = scope === 'project' ? 'global' : 'project';
    const proj = st.proj;
    const moved = to === 'global' && proj ? refs.map((r) => (r.title ? r : { ...r, title: proj.project.name, project: proj.dir })) : refs;
    void persist(to, { ...entry, refs: moved, chapter: undefined }, scope, `Đã chuyển “${g.source}” sang sổ tay ${SCOPE_LABEL[to]}.`);
  };
  return (
    <div className="gl-item">
      <div className="row">
        <button className="link zh gl-term" title="Tra cụm này" onClick={() => st.setLookup(g.source, '', st.seg)}>{g.source}</button>
        <span>— {g.retained || <i className="muted">(chưa có cách dịch)</i>}</span>
        {g.kind && <span className="badge">{g.kind}</span>}
        <span className={`badge ${scope === 'global' ? 'd-name' : 'd-vp'}`}>{SCOPE_LABEL[scope]}</span>
        {g.use && <span className="badge ok" title="Đang được dùng khi dịch máy">{g.use === 'name' ? 'Name' : 'VP'}</span>}
        <span className="grow" />
        <button className="link" onClick={() => st.editNote({ entry, scope, from: scope })}>sửa</button>
        {hasProject && <button className="link" title={scope === 'project' ? 'Dùng chung cho mọi truyện' : 'Chỉ giữ cho truyện này'} onClick={move}>{scope === 'project' ? '→ chung' : '→ truyện'}</button>}
        <button className="link danger" onClick={remove} aria-label="Xoá mục"><X size={14} /></button>
      </div>
      {(g.hv || g.components || g.meaning) && <div className="small">{[g.hv && `[${g.hv}]`, g.components, g.meaning].filter(Boolean).join(' — ')}</div>}
      {g.context && <div className="small muted">Trong truyện: {g.context}</div>}
      {(g.plain_vi || g.recommendation) && <div className="small muted">{[g.plain_vi && `Dễ hiểu: ${g.plain_vi}`, g.recommendation].filter(Boolean).join(' · ')}</div>}
      {g.note && <div className="small">✎ {g.note}</div>}
      <div className="chips">
        {g.tags?.map((t) => <span key={t} className="chip tag">#{t}</span>)}
        {refs.slice(0, 14).map((r, i) => <button key={i} className="chip link" title={r.quote} onClick={() => jumpTo(r)}>{refLabel(r)}</button>)}
        {refs.length > 14 && <span className="muted small">+{refs.length - 14} chỗ nữa</span>}
        {hasProject && <button className="chip link" disabled={busy} onClick={find}>{busy ? 'đang tìm…' : 'tìm trong truyện'}</button>}
      </div>
      {occ && (
        <div className="occ">
          <div className="row">
            <span className="small grow">{occ.total ? `Xuất hiện ${occ.total} lần trong ${occ.chapters.length} chương:` : 'Không thấy trong truyện đang mở.'}</span>
            {!!occ.chapters.length && <button className="link" onClick={keepChapters}>ghi các chương này vào mục</button>}
            <button className="link" onClick={() => setOcc(null)}>đóng</button>
          </div>
          <div className="chips">
            {occ.chapters.slice(0, 200).map((c) => (
              <button key={c.ch} className="chip link" title={`${c.title}: ${c.snippet}`} onClick={() => jumpTo(c)}>ch. {c.ch}{c.count > 1 ? ` ×${c.count}` : ''}</button>
            ))}
            {occ.chapters.length > 200 && <span className="muted small">… và {occ.chapters.length - 200} chương nữa</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export function Notebook() {
  const proj = useStore((s) => s.proj);
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<'all' | NoteScope>('all');
  const [kind, setKind] = useState('');
  const [fmt, setFmt] = useState<'xlsx' | 'csv' | 'json' | 'md' | 'qt'>('xlsx');
  const st = useStore.getState();

  const all = useMemo<ScopedNote[]>(() => {
    if (!proj) return [];
    return [...proj.glossary.map((g) => ({ ...g, scope: 'project' as const })), ...proj.notebook.map((g) => ({ ...g, scope: 'global' as const }))];
  }, [proj?.glossary, proj?.notebook]); // eslint-disable-line react-hooks/exhaustive-deps
  const kinds = useMemo(() => [...new Set(all.map((g) => g.kind).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'vi')), [all]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    const chNo = /^ch(?:ương|uong)?\.?\s*(\d+)$/i.exec(q.trim());
    return all
      .filter((g) => scope === 'all' || g.scope === scope)
      .filter((g) => !kind || g.kind === kind)
      .filter((g) => {
        if (!t) return true;
        if (chNo) return (g.refs ?? []).some((r) => r.ch === Number(chNo[1])) || g.chapter === Number(chNo[1]);
        if (t.startsWith('#')) return (g.tags ?? []).some((x) => x.toLowerCase().includes(t.slice(1)));
        return [g.source, g.retained, g.hv, g.meaning, g.context, g.note, g.kind, ...(g.tags ?? [])].some((x) => x?.toLowerCase().includes(t));
      })
      .sort((a, b) => (b.updated ?? 0) - (a.updated ?? 0));
  }, [all, q, scope, kind]);

  if (!proj) return <div className="pane-empty">Chưa mở truyện.</div>;
  const doExport = async () => {
    const r = await run(() => api.exportNotes(scope, fmt), (x) => `Đã xuất ${x.count} mục.`);
    if (r) saveFile(r.file);
  };
  return (
    <div className="panel" data-guide="notes">
      <div className="panel-bar">
        <input className="grow" placeholder="Tìm trong sổ tay… (gõ “ch 59” để lọc theo chương, “#thẻ” để lọc theo thẻ)" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn sm primary" onClick={() => newNote()}>＋ Thêm</button>
      </div>
      <div className="panel-bar">
        <select value={scope} onChange={(e) => setScope(e.target.value as typeof scope)} title="Phạm vi">
          <option value="all">Tất cả ({all.length})</option>
          <option value="project">Truyện này ({proj.glossary.length})</option>
          <option value="global">Dùng chung ({proj.notebook.length})</option>
        </select>
        <select value={kind} onChange={(e) => setKind(e.target.value)} title="Loại">
          <option value="">Mọi loại</option>
          {kinds.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <span className="grow" />
        <button className="btn sm" onClick={() => st.openTables('notes')} title="Nhập từ Excel, CSV, JSON hoặc dán từ bảng tính">Nhập…</button>
        <select value={fmt} onChange={(e) => setFmt(e.target.value as typeof fmt)} title="Định dạng xuất">
          <option value="xlsx">Excel</option>
          <option value="csv">CSV</option>
          <option value="json">JSON (đầy đủ, để nhập lại)</option>
          <option value="md">Markdown</option>
          <option value="qt">TXT kiểu QT (gốc=dịch)</option>
        </select>
        <button className="btn sm" onClick={doExport} title="Xuất phần đang chọn ở ô phạm vi">Xuất</button>
      </div>
      <div className="scroll pad">
        {!all.length && (
          <p className="muted">
            Sổ tay là từ điển của riêng bạn: ghi lại một từ nghĩa là gì, nhắc tới ở chương nào, để sau này tìm lại. Bôi chữ ở khung văn bản rồi bấm “＋ Sổ tay” ở khung Tra cứu, hoặc bấm “＋ Thêm” ở trên. Mỗi mục lưu cho riêng truyện này hoặc dùng chung cho mọi truyện của bạn.
          </p>
        )}
        {list.slice(0, 300).map((g) => <Item key={g.scope + g.id} g={g} />)}
        {list.length > 300 && <p className="muted small">Đang hiện 300/{list.length} mục — gõ từ khoá để thu hẹp.</p>}
        {!!all.length && !list.length && <p className="muted">Không có mục nào khớp.</p>}
      </div>
    </div>
  );
}
