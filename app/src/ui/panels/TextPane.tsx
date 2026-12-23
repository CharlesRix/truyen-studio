// Một cửa sổ hiển thị một lớp của chương hiện tại (bản gốc / phiên âm / bản máy / lớp văn bản).
import type { IDockviewPanelProps } from 'dockview-react';
import { ArrowDownToLine, ArrowUpToLine, Circle, CircleCheck, CircleDot, Flag, MessageSquareText } from 'lucide-react';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { quoteSpans } from '../../core/dialogue/quotes';
import { wordDiff } from '../../core/edit/diff';
import { layout, piecesToText, type Piece, type Tok } from '../../core/engine/translate';
import { escapeRegExp } from '../../core/text';
import type { Character, LayerDef, QuoteAttr, Segment } from '../../core/types';
import { api } from '../api';
import { run, scrollBus, useLang, useStore } from '../store';

export function shortName(c: Character | undefined): string {
  if (!c) return '?';
  return c.vi.split(' ')[0];
}

export const STATUS_LABEL = ['Thô', 'Đã sửa', 'Đã duyệt'];
// Mảng rỗng cố định cho selector khi chưa mở truyện (tránh trả về mảng mới mỗi lần render).
const NO_CHARS: Character[] = [];
export const NO_LAYERS: LayerDef[] = [];

interface RowProps {
  i: number;
  seg: Segment;
  layer: LayerDef;
  paneId: string;
  vp?: Tok[];
  hv?: Tok[];
  attrs?: QuoteAttr[];
  isTarget: boolean;
  nameRe: RegExp | null;
  nameColor: Map<string, string>;
  nextMerged: boolean;
  /** Văn bản của lớp đem ra so sánh (undefined = không so). */
  cmp?: string;
}

export function StatusIcon({ st, size = 15 }: { st: number; size?: number }) {
  return st === 2 ? <CircleCheck size={size} /> : st === 1 ? <CircleDot size={size} /> : <Circle size={size} />;
}

function tokClass(k: Tok['k']): string {
  return k === 'name' ? 'tk tk-name' : k === 'rule' ? 'tk tk-rule' : k === 'hv' ? 'tk tk-hv' : k === 'p' ? 'tk-p' : 'tk';
}

function SpeakerChip({ i, k, attr, all }: { i: number; k: number; attr: QuoteAttr; all: QuoteAttr[] }) {
  const chars = useStore((s) => s.proj?.chars ?? NO_CHARS);
  const [open, setOpen] = useState(false);
  const [sp, setSp] = useState(attr[0] ?? '');
  const [li, setLi] = useState(attr[1] ?? '');
  const byId = (id: string | null) => chars.find((c) => c.id === id);
  const label = attr[0] ? `${shortName(byId(attr[0]))}→${attr[1] ? shortName(byId(attr[1])) : '?'}` : '?';
  const save = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const st = useStore.getState();
    const next = all.map((a, n): QuoteAttr => (n === k ? [sp || null, li || null, sp ? 3 : 0, 'u'] : a));
    await run(() => api.saveSeg(st.chapterId!, i, { q: next }));
    await st.reloadChapter();
    setOpen(false);
  };
  return (
    <span className="chipwrap" contentEditable={false}>
      <button
        className={`chip conf${attr[2]} src-${attr[3]}`}
        title={attr[0] ? `Người nói → người nghe (độ tin cậy ${attr[2]}/3, nguồn: ${attr[3] === 'u' ? 'bạn chốt' : attr[3] === 'a' ? 'AI' : 'quy tắc'})` : 'Chưa xác định người nói — bấm để chọn'}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
      >
        {label}
      </button>
      {open && (
        <span className="chip-pop" onClick={(e) => e.stopPropagation()}>
          <select value={sp} onChange={(e) => setSp(e.target.value)}>
            <option value="">— người nói —</option>
            {chars.map((c) => (
              <option key={c.id} value={c.id}>{c.vi}</option>
            ))}
          </select>
          <span>→</span>
          <select value={li} onChange={(e) => setLi(e.target.value)}>
            <option value="">— người nghe —</option>
            {chars.map((c) => (
              <option key={c.id} value={c.id}>{c.vi}</option>
            ))}
          </select>
          <button className="btn sm primary" onClick={save}>Lưu</button>
        </span>
      )}
    </span>
  );
}

function colorNames(text: string, re: RegExp | null, colors: Map<string, string>): React.ReactNode {
  if (!re || !text) return text;
  const out: React.ReactNode[] = [];
  let last = 0;
  re.lastIndex = 0;
  let m: RegExpExecArray | null;
  let n = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(
      <span key={n++} className="nm" style={{ color: colors.get(m[0].toLowerCase()) }}>
        {m[0]}
      </span>,
    );
    last = m.index + m[0].length;
  }
  if (!out.length) return text;
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export const Row = memo(function Row({ i, seg, layer, paneId, vp, hv, attrs, isTarget, nameRe, nameColor, nextMerged, cmp }: RowProps) {
  const active = useStore((s) => s.seg === i);
  const hl = useStore((s) => (s.hl && s.hl.seg === i ? s.hl : null));
  const showSpeakers = useStore((s) => s.showSpeakers);
  const lang = useLang();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [noteOpen, setNoteOpen] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const kind = layer.kind;
  const raw = seg.raw;
  const merged = !!seg.mg?.[layer.id];
  const text = kind === 'text' ? (seg.t[layer.id] ?? '') : '';

  const pick = useCallback(
    (tok: Tok) => {
      const st = useStore.getState();
      st.setSeg(i, paneId);
      st.setHl({ seg: i, s: tok.s, e: tok.e });
      // Tiếng Trung viết liền: gửi dài hơn một chút để tra được cả cụm dài. Tiếng Anh, tiếng Hàn đã tách từ.
      st.setLookup(raw.slice(tok.s, lang === 'zh' ? Math.min(raw.length, tok.s + 14) : tok.e), raw, i);
    },
    [i, paneId, raw, lang],
  );
  const isHl = (tok: Tok) => !!hl && tok.s < hl.e && tok.e > hl.s;

  const body = useMemo(() => {
    if (kind === 'raw' && vp) {
      const quotes = showSpeakers && attrs?.length ? quoteSpans(raw) : [];
      const out: React.ReactNode[] = [];
      let pos = 0;
      // Bản máy tiếng Anh, tiếng Hàn đổi trật tự từ: xếp lại theo vị trí trong bản gốc.
      const toks = lang === 'zh' ? vp : [...vp].sort((a, b) => a.s - b.s);
      toks.forEach((tok, ti) => {
        if (tok.s < pos) return;
        if (tok.s > pos) out.push(raw.slice(pos, tok.s));
        const qi = quotes.findIndex((q) => q.s - 1 === tok.s);
        if (qi >= 0 && attrs && attrs[qi] && quotes.length === attrs.length) out.push(<SpeakerChip key={'c' + ti} i={i} k={qi} attr={attrs[qi]} all={attrs} />);
        out.push(
          <span key={ti} className={tokClass(tok.k) + (isHl(tok) ? ' hl' : '')} onClick={tok.k === 'p' ? undefined : (e) => (e.stopPropagation(), pick(tok))}>
            {raw.slice(tok.s, tok.e)}
          </span>,
        );
        pos = tok.e;
      });
      if (pos < raw.length) out.push(raw.slice(pos));
      return out;
    }
    if (kind === 'hv' || kind === 'vp' || kind === 'vpall') {
      const toks = kind === 'hv' ? hv : vp;
      if (!toks) return null;
      const pieces: Piece[] = layout(toks, raw, kind === 'vpall' ? 'all' : 'one', kind !== 'hv');
      return pieces.map((p, n) =>
        p.t < 0 ? (
          p.x
        ) : (
          <span key={n} className={tokClass(toks[p.t].k) + (isHl(toks[p.t]) ? ' hl' : '')} onClick={toks[p.t].k === 'p' ? undefined : (e) => (e.stopPropagation(), pick(toks[p.t]))}>
            {p.x}
          </span>
        ),
      );
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, raw, vp, hv, hl, attrs, showSpeakers]);

  const startEdit = () => {
    if (kind !== 'text' || merged) return;
    setDraft(text);
    setEditing(true);
  };
  useLayoutEffect(() => {
    const ta = taRef.current;
    if (editing && ta) {
      ta.style.height = 'auto';
      ta.style.height = ta.scrollHeight + 2 + 'px';
    }
  }, [editing, draft]);
  useEffect(() => {
    if (editing) taRef.current?.focus();
  }, [editing]);

  const commit = async (next?: boolean) => {
    setEditing(false);
    const st = useStore.getState();
    if (draft !== text && st.chapterId !== null) {
      const r = await run(() => api.saveSeg(st.chapterId!, i, { layer: layer.id, text: draft }));
      if (r) {
        st.updateSeg(i, r.seg);
        const proj = st.proj;
        if (proj) st.patchProject({ project: { ...proj.project, chapters: proj.project.chapters.map((c) => (c.id === r.meta.id ? r.meta : c)) } });
      }
    }
    if (next) st.setSeg(i + 1, 'nav:' + Date.now());
  };
  const patch = async (b: { st?: 0 | 1 | 2; note?: string; bm?: boolean }) => {
    const st = useStore.getState();
    const r = await run(() => api.saveSeg(st.chapterId!, i, b));
    if (r) {
      st.updateSeg(i, r.seg);
      const proj = st.proj;
      if (proj) st.patchProject({ project: { ...proj.project, chapters: proj.project.chapters.map((c) => (c.id === r.meta.id ? r.meta : c)) } });
    }
  };
  const align = async (op: 'merge' | 'split', at: number) => {
    const st = useStore.getState();
    const r = await run(() => api.align(st.chapterId!, { seg: at, layer: layer.id, op }));
    if (r) {
      st.setHistory(r.history);
      await st.reloadChapter();
    }
  };

  const onMouseUp = (e: React.MouseEvent) => {
    if (kind !== 'raw') return;
    const sel = (e.currentTarget.ownerDocument.defaultView ?? window).getSelection();
    const t = sel && !sel.isCollapsed ? sel.toString().replace(/\s+/g, lang === 'zh' ? '' : ' ').trim() : '';
    if (t && t.length <= (lang === 'zh' ? 30 : 80) && (lang === 'zh' ? /[㐀-鿿]/ : /\p{L}/u).test(t)) {
      const st = useStore.getState();
      const at = raw.indexOf(t);
      if (at >= 0) st.setHl({ seg: i, s: at, e: at + t.length });
      st.setLookup(t, raw, i);
    }
  };

  const st = seg.st ?? 0;
  return (
    <div
      className={`seg k-${kind}${active ? ' active' : ''}${merged ? ' merged' : ''}${isTarget ? ' target st' + st : ''}`}
      data-seg={i}
      onClick={() => {
        useStore.getState().setSeg(i, paneId);
        if (isTarget && !editing) startEdit();
      }}
      onDoubleClick={() => !editing && startEdit()}
      onMouseUp={onMouseUp}
    >
      <span className="gut">{i + 1}</span>
      <div className="segbody">
        {kind === 'text' ? (
          merged ? (
            <span className="mg-note">
              gộp với đoạn trên
              <button className="link" onClick={(e) => (e.stopPropagation(), align('split', i - 1))} title="Tách đoạn này khỏi đoạn trên">tách</button>
            </span>
          ) : editing ? (
            <textarea
              ref={taRef}
              value={draft}
              spellCheck={false}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => commit()}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setEditing(false);
                } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  commit(true);
                } else if (e.key === 's' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  commit();
                }
              }}
            />
          ) : cmp !== undefined && (text || cmp) && text !== cmp ? (
            <span className="txt diff">
              {wordDiff(cmp, text).map((d, n) => (d.t === '=' ? d.x : d.t === '+' ? <ins key={n}>{d.x}</ins> : <del key={n}>{d.x}</del>))}
            </span>
          ) : text ? (
            <span className="txt">{colorNames(text, nameRe, nameColor)}</span>
          ) : (
            <span className="empty">{isTarget ? 'Bấm để viết bản dịch' : '(trống)'}</span>
          )
        ) : (
          body
        )}
        {isTarget && seg.note && !noteOpen && <div className="note" onClick={(e) => (e.stopPropagation(), setNoteOpen(true))}><MessageSquareText size={12} /> {seg.note}</div>}
        {isTarget && noteOpen && (
          <input
            className="note-input"
            autoFocus
            defaultValue={seg.note ?? ''}
            placeholder="Ghi chú cho đoạn này (Enter để lưu, để trống để xoá)"
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => (setNoteOpen(false), e.target.value !== (seg.note ?? '') && patch({ note: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'Escape') setNoteOpen(false);
            }}
          />
        )}
      </div>
      {isTarget && !merged && (
        <span className="tools" onClick={(e) => e.stopPropagation()}>
          <button className={`stbtn st${st}`} title={`Trạng thái: ${STATUS_LABEL[st]} — bấm để đổi`} onClick={() => patch({ st: ((st + 1) % 3) as 0 | 1 | 2 })}>
            <StatusIcon st={st} />
          </button>
          <button title="Ghi chú" aria-label="Ghi chú" onClick={() => setNoteOpen(true)}><MessageSquareText size={15} /></button>
          <button title={seg.bm ? 'Bỏ đánh dấu' : 'Đánh dấu đoạn'} className={seg.bm ? 'on' : ''} onClick={() => patch({ bm: !seg.bm })}><Flag size={15} /></button>
          {i > 0 && <button title="Gộp đoạn này vào đoạn trên" onClick={() => align('merge', i)}><ArrowUpToLine size={15} /></button>}
          {nextMerged && <button title="Tách phần sau dòng xuống hàng cuối sang đoạn kế" onClick={() => align('split', i)}><ArrowDownToLine size={15} /></button>}
        </span>
      )}
    </div>
  );
});

/** Biểu thức nhận tên nhân vật trong bản Việt và màu của từng tên. */
export function useNameColors() {
  const chars = useStore((s) => s.proj?.chars);
  return useMemo(() => {
    const colors = new Map<string, string>();
    const names: string[] = [];
    for (const c of chars ?? []) {
      if (!c.color) continue;
      for (const v of [c.vi, ...c.viAlt]) {
        if (v.length < 2) continue;
        colors.set(v.toLowerCase(), c.color);
        names.push(v);
      }
    }
    names.sort((a, b) => b.length - a.length);
    return {
      nameRe: names.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}])`, 'giu') : null,
      nameColor: colors,
    };
  }, [chars]);
}

/** Cuộn đồng bộ giữa các khung; phần tử con thứ n của `ref` là đoạn thứ n. */
export function useSegSync(ref: RefObject<HTMLDivElement | null>, paneId: string) {
  const chapter = useStore((s) => s.chapter);
  const seg = useStore((s) => s.seg);
  const segSrc = useStore((s) => s.segSrc);

  // Đồng bộ cuộn.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let lock = 0;
    const onScroll = () => {
      if (scrollBus.active !== paneId || Date.now() < lock) return;
      const top = el.scrollTop;
      const rows = el.children;
      let lo = 0;
      let hi = rows.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        const r = rows[mid] as HTMLElement;
        if (r.offsetTop + r.offsetHeight <= top) lo = mid + 1;
        else hi = mid;
      }
      const r = rows[lo] as HTMLElement | undefined;
      if (!r) return;
      scrollBus.emit(lo, Math.max(0, Math.min(1, (top - r.offsetTop) / Math.max(1, r.offsetHeight))), paneId);
    };
    const unsub = scrollBus.sub((s, frac, src) => {
      if (src === paneId) return;
      const r = el.children[s] as HTMLElement | undefined;
      if (!r) return;
      lock = Date.now() + 80;
      el.scrollTop = r.offsetTop + r.offsetHeight * frac;
    });
    const enter = () => (scrollBus.active = paneId);
    el.addEventListener('scroll', onScroll, { passive: true });
    el.addEventListener('mouseenter', enter);
    el.addEventListener('focusin', enter);
    el.addEventListener('wheel', enter, { passive: true });
    return () => {
      unsub();
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('mouseenter', enter);
      el.removeEventListener('focusin', enter);
      el.removeEventListener('wheel', enter);
    };
  }, [paneId, chapter?.id]);

  // Đoạn đang chọn đổi từ nơi khác → cuộn tới.
  useEffect(() => {
    const el = ref.current;
    if (!el || segSrc === paneId) return;
    const r = el.children[seg] as HTMLElement | undefined;
    if (!r) return;
    const nav = segSrc.startsWith('nav:');
    const visible = r.offsetTop >= el.scrollTop && r.offsetTop + r.offsetHeight <= el.scrollTop + el.clientHeight;
    if (nav || !visible) el.scrollTop = Math.max(0, r.offsetTop - (nav ? 8 : el.clientHeight / 3));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seg, segSrc, chapter?.id]);
}

/** Chọn lớp mà các công cụ hiệu đính sẽ ghi vào. */
export async function setTargetLayer(id: string) {
  const r = await run(() => api.saveProjectSettings({ settings: { targetLayer: id } }));
  if (r) useStore.getState().patchProject({ project: r.project });
}

/** Điền nội dung chương đang mở của một lớp bằng nội dung lớp khác. */
export async function fillLayer(from: string, to: string) {
  const st = useStore.getState();
  const layers = st.proj?.project.layers ?? NO_LAYERS;
  const name = (id: string) => layers.find((l) => l.id === id)?.name ?? id;
  const chapter = st.chapter;
  if (!from || !chapter) return;
  const filled = chapter.segs.some((s) => s.t[to] || s.mg?.[to]);
  if (filled && !confirm(`Ghi đè lớp “${name(to)}” của chương này bằng nội dung lớp “${name(from)}”? (hoàn tác được)`)) return;
  const r = await run(() => api.copyLayer({ from, to, chapters: [chapter.id], overwrite: true }), 'Đã điền nội dung cho chương này.');
  if (r) {
    st.patchProject({ project: r.project, history: r.history });
    await st.reloadChapter();
  }
}

export function TextPane(props: IDockviewPanelProps<{ layer: string }>) {
  const layerId = props.params.layer;
  const paneId = props.api.id;
  const layer = useStore((s) => s.proj?.project.layers.find((l) => l.id === layerId));
  const layers = useStore((s) => s.proj?.project.layers ?? NO_LAYERS);
  const target = useStore((s) => s.proj?.project.settings.targetLayer);
  const chapter = useStore((s) => s.chapter);
  const conv = useStore((s) => s.conv);
  const attrs = useStore((s) => s.attrs);
  const fontSize = useStore((s) => s.fontSize);
  const ref = useRef<HTMLDivElement>(null);
  const [cmpLayer, setCmpLayer] = useState('');

  const { nameRe, nameColor } = useNameColors();
  useSegSync(ref, paneId);

  if (!layer) return <div className="pane-empty">Lớp “{layerId}” không còn trong project.</div>;
  if (!chapter) return <div className="pane-empty">Mở một chương để xem lớp này.</div>;
  const isText = layer.kind === 'text';
  const isTarget = isText && layer.id === target;
  const filled = isText ? chapter.segs.filter((s) => s.t[layer.id] || s.mg?.[layer.id]).length : 0;

  const cmpDef = isText && cmpLayer ? layers.find((l) => l.id === cmpLayer) : undefined;
  const cmpOf = (s: Segment, i: number): string | undefined => {
    if (!cmpDef) return undefined;
    if (cmpDef.kind === 'vp') return conv[i] ? piecesToText(layout(conv[i].vp, s.raw, 'one')) : '';
    return s.t[cmpDef.id] ?? '';
  };

  return (
    <div className="pane">
      {isText && (
        <div className="pane-bar">
          <span className="muted">{filled}/{chapter.segs.length} đoạn</span>
          {isTarget && <span className="badge accent">lớp đang hiệu đính</span>}
          <span className="grow" />
          <select value={cmpLayer} onChange={(e) => setCmpLayer(e.target.value)} title="Tô khác biệt so với một lớp khác: xanh = có ở lớp này, đỏ gạch = chỉ có ở lớp kia">
            <option value="">So với…</option>
            {layers.filter((l) => l.id !== layer.id && (l.kind === 'text' || l.kind === 'vp')).map((l) => (
              <option key={l.id} value={l.id}>So với: {l.name}</option>
            ))}
          </select>
          <select value="" onChange={(e) => fillLayer(e.target.value, layer.id)} title="Điền nội dung chương này từ lớp khác">
            <option value="">Lấy nội dung từ…</option>
            {layers.filter((l) => l.id !== layer.id && l.kind !== 'raw').map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </select>
          {!isTarget && (
            <button
              className="btn sm"
              title="Các công cụ hiệu đính sẽ ghi vào lớp này"
              onClick={() => setTargetLayer(layer.id)}
            >
              Hiệu đính lớp này
            </button>
          )}
        </div>
      )}
      <div className={`segs lang-${layer.kind === 'raw' ? 'zh' : 'vi'}`} ref={ref} style={{ fontSize }}>
        {chapter.segs.map((s, i) => (
          <Row
            key={chapter.id + ':' + i}
            i={i}
            seg={s}
            layer={layer}
            paneId={paneId}
            vp={conv[i]?.vp}
            hv={conv[i]?.hv}
            attrs={layer.kind === 'raw' ? attrs[i] : undefined}
            isTarget={isTarget}
            nameRe={isText ? nameRe : null}
            nameColor={nameColor}
            nextMerged={isText && !!chapter.segs[i + 1]?.mg?.[layer.id]}
            cmp={cmpOf(s, i)}
          />
        ))}
      </div>
    </div>
  );
}
