// Nhập raw và bản dịch có sẵn vào truyện.
import { alignParagraphs, applyAlignment, dropHanLines } from '../core/align/align';
import { chapterNoFromName, splitChapters, type RawChapter } from '../core/import/chapters';
import { splitParagraphs } from '../core/text';
import type { Chapter } from '../core/types';
import { baseName, isDocName, readDocument, sortDocs, stem, type Src } from './docs';
import type { ProjectStore } from './store';

export type Progress = (label: string, done: number, total: number) => void;

export function viTitle(title: string, no: number): string {
  const m = /^第\s*([零〇一二两三四五六七八九十百千0-9０-９]+)\s*章\s*(.*)$/.exec(title);
  return m ? `Chương ${no}` : title;
}

export interface ImportResult {
  chapters: number[];
  notes: string[];
}

/**
 * Nhập raw: mỗi file có thể chứa một hay nhiều chương.
 * mode 'file' = mỗi file một chương, số chương lấy từ tên file nếu có.
 * File được đọc lần lượt nên nhập hàng nghìn file cũng không ngốn bộ nhớ.
 */
export async function importRaw(store: ProjectStore, srcs: Src[], mode: 'auto' | 'file' = 'auto', progress?: Progress): Promise<ImportResult> {
  const notes: string[] = [];
  const ids: number[] = [];
  const files = sortDocs(srcs.filter((s) => isDocName(s.name)));
  if (srcs.length && !files.length) notes.push('Không có file .txt/.docx/.doc/.md nào trong phần đã chọn.');
  const taken = new Set(store.project.chapters.map((c) => c.id));
  let next = store.project.chapters.reduce((m, c) => Math.max(m, c.id), 0) + 1;
  let done = 0;
  for (const file of files) {
    progress?.('Đang nhập raw', done++, files.length);
    const name = baseName(file.name);
    let text: string;
    try {
      text = await readDocument(file);
    } catch (e) {
      notes.push(`${name}: ${(e as Error).message}`);
      continue;
    }
    let chapters: RawChapter[];
    const noFromName = chapterNoFromName(name);
    if (mode === 'file') {
      const paras = splitParagraphs(text);
      chapters = paras.length ? [{ title: paras[0].length <= 60 ? paras[0] : name, paras }] : [];
    } else chapters = splitChapters(text, stem(name));
    let saved = 0;
    for (const rc of chapters) {
      // Một file lớn chứa cả truyện: báo tiến độ theo số chương đã lưu.
      if (files.length === 1 && chapters.length > 50 && saved++ % 25 === 0) progress?.('Đang lưu chương', saved, chapters.length);
      const id = mode === 'file' && noFromName !== null && !taken.has(noFromName) ? noFromName : next;
      next = Math.max(next, id) + 1;
      taken.add(id);
      const ch: Chapter = { id, title: viTitle(rc.title, id), segs: rc.paras.map((raw, i) => ({ id: i, raw, t: {} })) };
      await store.saveChapter(ch, false);
      ids.push(id);
    }
    if (!chapters.length) notes.push(`${name}: không có nội dung`);
  }
  await store.saveProject();
  return { chapters: ids, notes };
}

/** Nhập một bản dịch vào lớp `layer` của chương `chapterId`, tự căn đoạn. */
export async function importLayerText(store: ProjectStore, chapterId: number, layer: string, text: string, save = true): Promise<string | null> {
  const ch = await store.loadChapter(chapterId);
  let paras = splitParagraphs(text);
  let note: string | null = null;
  const cleaned = dropHanLines(paras);
  if (cleaned.length !== paras.length && cleaned.length >= paras.length * 0.3) {
    note = `chương ${chapterId}: bỏ ${paras.length - cleaned.length} dòng tiếng Trung lẫn trong bản dịch`;
    paras = cleaned;
  }
  const raw = ch.segs.map((s) => s.raw);
  const names: Array<[string, string]> = [...store.names.entries()].map(([k, v]) => [k, v.split('/')[0]]);
  const units = alignParagraphs(raw, paras, names);
  applyAlignment(ch.segs, paras, units, layer);
  if (paras.length !== raw.length) {
    const merged = ch.segs.filter((s) => s.mg?.[layer]).length;
    const empty = ch.segs.filter((s) => !s.t[layer] && !s.mg?.[layer]).length;
    note = (note ? note + '; ' : `chương ${chapterId}: `) + `căn ${paras.length} đoạn dịch ↔ ${raw.length} đoạn raw (${merged} đoạn gộp, ${empty} đoạn trống)`;
  }
  if (save) await store.saveChapter(ch, false);
  return note;
}

/** Nhập nhiều file bản dịch (mỗi file một chương, ghép theo số trong tên file). */
export async function importLayerFiles(store: ProjectStore, srcs: Src[], layer: string, progress?: Progress): Promise<ImportResult> {
  const notes: string[] = [];
  const ids: number[] = [];
  const files = sortDocs(srcs.filter((s) => isDocName(s.name)));
  const known = new Set(store.project.chapters.map((c) => c.id));
  let done = 0;
  for (const file of files) {
    progress?.('Đang nhập bản dịch', done++, files.length);
    const name = baseName(file.name);
    const no = chapterNoFromName(name);
    if (no === null || !known.has(no)) {
      notes.push(`${name}: không khớp chương nào`);
      continue;
    }
    try {
      const note = await importLayerText(store, no, layer, await readDocument(file));
      if (note) notes.push(note);
      ids.push(no);
    } catch (e) {
      notes.push(`${name}: ${(e as Error).message}`);
    }
  }
  await store.saveProject();
  return { chapters: ids, notes };
}

/** Sao chép nội dung một lớp sang lớp khác (chỉ những chương lớp đích còn trống, trừ khi overwrite). */
export async function copyLayer(store: ProjectStore, from: string, to: string, chapterIds: number[], overwrite = false, progress?: Progress): Promise<number> {
  let n = 0;
  let done = 0;
  for (const id of chapterIds) {
    progress?.('Đang chép lớp', done++, chapterIds.length);
    const ch = await store.loadChapter(id);
    const hasTarget = ch.segs.some((s) => s.t[to]);
    if (hasTarget && !overwrite) continue;
    if (!ch.segs.some((s) => s.t[from])) continue;
    for (const s of ch.segs) {
      if (s.t[from] !== undefined) s.t[to] = s.t[from];
      else delete s.t[to];
      if (s.mg?.[from]) (s.mg ??= {})[to] = 1;
      else if (s.mg) delete s.mg[to];
    }
    await store.saveChapter(ch, false);
    n++;
  }
  await store.saveProject();
  return n;
}
