// Bốn không gian làm việc và bố cục khung mặc định của từng cái.
import type { DockviewApi } from 'dockview-react';
import { BookA, Columns3, ListChecks, PenLine, type LucideIcon } from 'lucide-react';
import { useStore, type WorkspaceId } from '../store';

export const WORKSPACES: Array<{ id: WorkspaceId; label: string; hint: string; icon: LucideIcon }> = [
  { id: 'dich', label: 'Dịch', hint: 'Dòng dịch và tra cứu', icon: PenLine },
  { id: 'doichieu', label: 'Đối chiếu', hint: 'Các lớp đặt cạnh nhau, cuộn đồng bộ', icon: Columns3 },
  { id: 'soat', label: 'Soát', hint: 'Duyệt thay đổi hàng loạt và soát lỗi', icon: ListChecks },
  { id: 'tuvung', label: 'Từ vựng', hint: 'Nhân vật, từ điển truyện, sổ tay', icon: BookA },
];

/** Các khung công cụ mở được từ nút Khung và bảng lệnh: [id, component, tên]. */
export const TOOLS: Array<[string, string, string]> = [
  ['flow', 'flow', 'Dòng dịch'],
  ['lookup', 'lookup', 'Tra cứu'],
  ['chars', 'chars', 'Nhân vật & xưng hô'],
  ['dict', 'dict', 'Từ điển truyện'],
  ['notes', 'notes', 'Sổ tay'],
  ['review', 'review', 'Duyệt thay đổi'],
  ['issues', 'issues', 'Vấn đề'],
  ['quick', 'quick', 'Dịch nhanh'],
  ['chapters', 'chapters', 'Chương'],
];
const TITLE = Object.fromEntries(TOOLS.map(([id, , t]) => [id, t]));

const key = (ws: WorkspaceId, dir: string) => `ts.layout.v5:${ws}:${dir}`;

export function saveLayout(dv: DockviewApi, ws: WorkspaceId, dir: string | undefined) {
  if (!dir || !dv.panels.length) return;
  try {
    localStorage.setItem(key(ws, dir), JSON.stringify(dv.toJSON()));
  } catch {}
}

export function loadLayout(dv: DockviewApi, ws: WorkspaceId, dir: string) {
  try {
    const saved = localStorage.getItem(key(ws, dir));
    if (saved) {
      dv.fromJSON(JSON.parse(saved));
      if (dv.panels.length) return;
    }
  } catch {}
  buildLayout(dv, ws);
}

export function buildLayout(dv: DockviewApi, ws: WorkspaceId) {
  const proj = useStore.getState().proj;
  const layers = proj?.project.layers ?? [];
  const target = proj?.project.settings.targetLayer ?? 'edit';
  const narrow = dv.width < 720;
  type Dir = 'right' | 'below' | 'within';
  const tool = (id: string, ref?: string, direction: Dir = 'right', inactive = false) =>
    dv.addPanel({ id, component: id, title: TITLE[id], ...(ref ? { position: { referencePanel: ref, direction: narrow && direction === 'right' ? 'below' : direction } } : {}), inactive });
  const text = (layer: string, ref?: string, direction: Dir = 'right', inactive = false) =>
    dv.addPanel({
      id: 'L:' + layer,
      component: 'text',
      title: layers.find((l) => l.id === layer)?.name ?? layer,
      params: { layer },
      ...(ref ? { position: { referencePanel: ref, direction: narrow && direction === 'right' ? 'below' : direction } } : {}),
      inactive,
    });
  const width = (id: string, ratio: number, min = 0) => dv.getPanel(id)?.group.api.setSize({ width: Math.max(min, Math.round(dv.width * ratio)) });
  const height = (id: string, ratio: number) => dv.getPanel(id)?.group.api.setSize({ height: Math.round(dv.height * ratio) });

  dv.clear();
  if (ws === 'dich') {
    tool('flow');
    tool('lookup', 'flow');
    tool('notes', 'lookup', 'within', true);
    tool('quick', 'lookup', 'within', true);
    if (narrow) height('lookup', 0.35);
    else width('lookup', 0.3, 330);
  } else if (ws === 'doichieu') {
    const others = layers.filter((l) => l.kind === 'text' && l.id !== target);
    const mid = others.find((l) => l.role === 'tho') ?? others[0];
    const midLayer = mid ? mid.id : 'vp';
    text('raw');
    text(midLayer, 'L:raw');
    text(target, 'L:' + midLayer);
    // Truyện tiếng Anh không có lớp phiên âm.
    const under = layers.some((l) => l.kind === 'hv') ? 'hv' : 'vpall';
    text(under, 'L:raw', 'below');
    if (under === 'hv') text('vpall', 'L:hv', 'within', true);
    for (const l of others) if (l !== mid) text(l.id, 'L:' + midLayer, 'within', true);
    if (mid) text('vp', 'L:' + midLayer, 'within', true);
    tool('lookup', 'L:' + target, 'below');
    height('L:' + under, 0.32);
    height('lookup', 0.32);
  } else if (ws === 'soat') {
    tool('review');
    tool('flow', 'review');
    tool('issues', 'review', 'below');
    if (!narrow) width('review', 0.42, 420);
    height('issues', 0.42);
  } else {
    tool('chars');
    tool('dict', 'chars');
    tool('notes', 'dict', 'below');
    tool('lookup', 'notes', 'within', true);
    if (!narrow) width('chars', 0.55, 420);
  }
}
