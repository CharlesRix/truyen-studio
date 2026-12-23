// Nhóm đoạn theo lớp: khi bản dịch gộp nhiều đoạn raw thành một, nội dung nằm ở đoạn đầu nhóm.
import type { Chapter } from '../types';

export interface Group {
  /** Chỉ số đoạn đầu nhóm. */
  i: number;
  /** Các chỉ số đoạn raw trong nhóm. */
  idx: number[];
  raw: string;
  text: string;
}

export function layerGroups(ch: Chapter, layer: string): Group[] {
  const groups: Group[] = [];
  for (let i = 0; i < ch.segs.length; i++) {
    const seg = ch.segs[i];
    if (seg.mg?.[layer] && groups.length) {
      const g = groups[groups.length - 1];
      g.idx.push(i);
      g.raw += '\n' + seg.raw;
    } else {
      groups.push({ i, idx: [i], raw: seg.raw, text: seg.t[layer] ?? '' });
    }
  }
  return groups;
}

export function chapterStats(ch: Chapter, textLayers: string[]): { filled: Record<string, number>; done: number } {
  const filled: Record<string, number> = {};
  for (const l of textLayers) filled[l] = 0;
  let done = 0;
  for (const s of ch.segs) {
    for (const l of textLayers) if (s.t[l] || s.mg?.[l]) filled[l]++;
    if (s.st === 2) done++;
  }
  return { filled, done };
}
