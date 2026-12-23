// Dòng dịch: mỗi đoạn là một thẻ, xếp bản gốc, bản dịch máy và bản dịch của bạn ngay dưới nhau.
import type { IDockviewPanelProps } from 'dockview-react';
import { memo, useMemo, useRef, useState } from 'react';
import { LANG_INFO } from '../../core/lang/lang';
import type { LayerDef, QuoteAttr, Segment } from '../../core/types';
import type { Conv } from '../api';
import { flowLayers, rememberFlowLayers, useLang, useStore } from '../store';
import { fillLayer, NO_LAYERS, Row, setTargetLayer, STATUS_LABEL, useNameColors, useSegSync } from './TextPane';

interface CardProps {
  i: number;
  seg: Segment;
  layers: LayerDef[];
  target: string;
  paneId: string;
  conv?: Conv;
  attrs?: QuoteAttr[];
  nameRe: RegExp | null;
  nameColor: Map<string, string>;
  next?: Segment;
}

const Card = memo(function Card({ i, seg, layers, target, paneId, conv, attrs, nameRe, nameColor, next }: CardProps) {
  const active = useStore((s) => s.seg === i);
  const st = seg.st ?? 0;
  // Tên ngắn cho các lớp tính tự động; lớp văn bản giữ tên bạn đặt.
  const tag = LANG_INFO[useLang()].tag;
  return (
    <article className={`card st${st}${active ? ' active' : ''}${seg.bm ? ' bm' : ''}`}>
      <span className="card-no" title={`Đoạn ${i + 1} · ${STATUS_LABEL[st]}${seg.bm ? ' · đã đánh dấu' : ''}`}>{i + 1}</span>
      <div className="card-lines">
        {layers.map((l) => (
          <div key={l.id} className={`line ln-${l.kind}${l.id === target ? ' ln-target' : ''}`}>
            <span className="line-tag">{tag[l.kind] ?? l.name}</span>
            <Row
              i={i}
              seg={seg}
              layer={l}
              paneId={paneId}
              vp={conv?.vp}
              hv={conv?.hv}
              attrs={l.kind === 'raw' ? attrs : undefined}
              isTarget={l.id === target}
              nameRe={l.kind === 'text' ? nameRe : null}
              nameColor={nameColor}
              nextMerged={l.kind === 'text' && !!next?.mg?.[l.id]}
            />
          </div>
        ))}
      </div>
    </article>
  );
});

export function Flow(props: IDockviewPanelProps) {
  const paneId = props.api.id;
  const dir = useStore((s) => s.proj?.dir ?? '');
  const layers = useStore((s) => s.proj?.project.layers ?? NO_LAYERS);
  const target = useStore((s) => s.proj?.project.settings.targetLayer ?? 'edit');
  const chapter = useStore((s) => s.chapter);
  const conv = useStore((s) => s.conv);
  const attrs = useStore((s) => s.attrs);
  const fontSize = useStore((s) => s.fontSize);
  const tag = LANG_INFO[useLang()].tag;
  const ref = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<{ dir: string; ids: string[] } | null>(null);
  const { nameRe, nameColor } = useNameColors();
  useSegSync(ref, paneId);

  const filled = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of layers) if (l.kind === 'text') m.set(l.id, chapter?.segs.filter((s) => s.t[l.id] || s.mg?.[l.id]).length ?? 0);
    return m;
  }, [layers, chapter]);

  const chosen = picked?.dir === dir ? picked.ids : flowLayers(dir);
  // Mặc định: bản gốc, bản máy và những lớp dịch đã có nội dung trong chương này.
  const isOn = (l: LayerDef) => l.id === target || (chosen ? chosen.includes(l.id) : l.kind === 'raw' || l.kind === 'vp' || (l.kind === 'text' && !!filled.get(l.id)));
  const onKey = layers.filter(isOn).map((l) => l.id).join('|');
  // Lớp đang hiệu đính luôn nằm cuối thẻ.
  const visible = useMemo(() => {
    const ids = onKey.split('|');
    const on = layers.filter((l) => ids.includes(l.id));
    return [...on.filter((l) => l.id !== target), ...on.filter((l) => l.id === target)];
  }, [layers, onKey, target]);

  if (!chapter) return <div className="pane-empty">Mở một chương để bắt đầu dịch.</div>;
  const toggle = (id: string) => {
    const cur = layers.filter(isOn).map((l) => l.id);
    const ids = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    rememberFlowLayers(dir, ids);
    setPicked({ dir, ids });
  };
  const textLayers = layers.filter((l) => l.kind === 'text');

  return (
    <div className="pane">
      <div className="pane-bar flow-bar">
        <div className="toggles" role="group" aria-label="Các lớp hiện trong thẻ">
          {layers.map((l) => (
            <button key={l.id} className={`tgl${isOn(l) ? ' on' : ''}`} aria-pressed={isOn(l)} disabled={l.id === target} onClick={() => toggle(l.id)} title={l.id === target ? 'Lớp đang hiệu đính, luôn hiện' : `Ẩn/hiện lớp ${l.name}`}>
              {tag[l.kind] ?? l.name}
            </button>
          ))}
        </div>
        <span className="grow" />
        <label className="inline-pick" title="Lớp nhận bản dịch bạn gõ và mọi công cụ hiệu đính">
          <span>Ghi vào</span>
          <select value={target} onChange={(e) => setTargetLayer(e.target.value)}>
            {textLayers.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        </label>
        <select value="" onChange={(e) => fillLayer(e.target.value, target)} title="Điền lớp đang ghi của chương này bằng nội dung lớp khác">
          <option value="">Lấy nội dung từ…</option>
          {layers.filter((l) => l.id !== target && l.kind !== 'raw').map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </div>
      <div className="segs flow" ref={ref} style={{ fontSize }}>
        {chapter.segs.map((s, i) => (
          <Card key={chapter.id + ':' + i} i={i} seg={s} layers={visible} target={target} paneId={paneId} conv={conv[i]} attrs={attrs[i]} nameRe={nameRe} nameColor={nameColor} next={chapter.segs[i + 1]} />
        ))}
      </div>
    </div>
  );
}
