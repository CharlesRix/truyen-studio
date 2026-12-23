// Xuất truyện ra DOCX / HTML / TXT / Markdown / XLSX / gói .qtpkg — trả về file trong bộ nhớ để tải xuống.
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';
import { pad } from '../core/text';
import type { Chapter, GlossaryEntry, Segment } from '../core/types';
import type { Progress } from './importer';
import type { ProjectStore } from './store';
import type { Vault } from './vault';

export interface ExportFile {
  name: string;
  mime: string;
  data: Uint8Array;
}

export const MIME = {
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  html: 'text/html;charset=utf-8',
  md: 'text/markdown;charset=utf-8',
  txt: 'text/plain;charset=utf-8',
  csv: 'text/csv;charset=utf-8',
  json: 'application/json',
  zip: 'application/zip',
  qtpkg: 'application/zip',
};

export interface ExportOptions {
  format: 'docx' | 'html' | 'txt' | 'md' | 'xlsx' | 'qtpkg';
  chapters: number[];
  /** Các lớp theo thứ tự cột. */
  layers: string[];
  /** parallel: bảng song song · clean: chỉ lớp đầu tiên, dạng đọc. */
  mode: 'parallel' | 'clean';
  glossary: boolean;
  fileName?: string;
}

export type TextGetter = (ch: Chapter, seg: Segment, layer: string) => string;

const utf8 = (s: string) => strToU8(s);

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function safeName(s: string): string {
  return s.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'export';
}

function layerName(store: ProjectStore, id: string): string {
  return store.project.layers.find((l) => l.id === id)?.name ?? id;
}

const STATUS = ['thô', 'đã sửa', 'đã duyệt'];

/** Duyệt lần lượt từng chương (không giữ cả truyện trong bộ nhớ). */
async function eachChapter(store: ProjectStore, ids: number[], progress: Progress | undefined, fn: (ch: Chapter) => void | Promise<void>) {
  let done = 0;
  for (const id of ids) {
    progress?.('Đang xuất', done++, ids.length);
    await fn(await store.loadChapter(id));
  }
}

export async function exportProject(store: ProjectStore, opt: ExportOptions, getText: TextGetter, progress?: Progress): Promise<ExportFile> {
  const baseName = safeName(opt.fileName || store.project.name);
  switch (opt.format) {
    case 'qtpkg':
      return { name: baseName + '.qtpkg', mime: MIME.qtpkg, data: await packProject(store.vault, progress) };
    case 'txt':
      return { name: baseName + '-txt.zip', mime: MIME.zip, data: await exportTxt(store, opt, getText, progress) };
    case 'md':
      return { name: baseName + '.md', mime: MIME.md, data: utf8(await buildMarkdown(store, opt, getText, progress)) };
    case 'html':
      return { name: baseName + '.html', mime: MIME.html, data: utf8(await buildHtml(store, opt, getText, progress)) };
    case 'xlsx':
      return { name: baseName + '.xlsx', mime: MIME.xlsx, data: await buildXlsx(store, opt, getText, progress) };
    case 'docx':
      return { name: baseName + '.docx', mime: MIME.docx, data: await buildDocx(store, opt, getText, progress) };
  }
}

// ---------- .qtpkg ----------

/** Gói toàn bộ két (trừ lịch sử hoàn tác) thành một file zip. */
export async function packProject(vault: Vault, progress?: Progress): Promise<Uint8Array> {
  const files: Zippable = {};
  const paths = (await vault.list()).filter((p) => !p.startsWith('history/') && !p.startsWith('export/') && !p.endsWith('.tmp'));
  let done = 0;
  for (const rel of paths) {
    progress?.('Đang đóng gói', done++, paths.length);
    const text = await vault.read(rel);
    if (text !== undefined) files[rel] = strToU8(text);
  }
  files['qtpkg.json'] = strToU8(JSON.stringify({ format: 'qtpkg', version: 1, created: new Date().toISOString() }));
  return zipSync(files, { level: 6 });
}

/** Ghi một tập file (đường dẫn → nội dung) của project vào két trống. Trả về tên truyện. */
export async function writeProjectFiles(entries: Array<[string, () => Promise<string>]>, vault: Vault, progress?: Progress): Promise<string> {
  // Người dùng có thể chọn thư mục cha hoặc gói có bọc thêm một thư mục ngoài cùng.
  const hit = entries.map(([p]) => p.replace(/\\/g, '/')).filter((p) => /(^|\/)project\.json$/.test(p)).sort((a, b) => a.length - b.length)[0];
  if (hit === undefined) throw new Error('Không tìm thấy project.json — đây không phải thư mục .qtp hay gói .qtpkg hợp lệ.');
  const prefix = hit.slice(0, -'project.json'.length);
  let name = 'Truyện';
  let done = 0;
  for (const [rawPath, read] of entries) {
    progress?.('Đang nạp truyện', done++, entries.length);
    const full = rawPath.replace(/\\/g, '/');
    if (!full.startsWith(prefix) || full.endsWith('/')) continue;
    const p = full.slice(prefix.length);
    if (p === 'qtpkg.json' || p.includes('..') || p.startsWith('history/') || p.startsWith('export/') || p.endsWith('.tmp')) continue;
    if (!/\.(json|txt)$/i.test(p)) continue;
    const text = await read();
    if (p === 'project.json') name = String(JSON.parse(text).name ?? name);
    await vault.write(p, text);
  }
  return name;
}

/** Bung gói .qtpkg vào một két trống. Trả về tên truyện. */
export async function unpackProject(pkg: Uint8Array, vault: Vault, progress?: Progress): Promise<string> {
  let zip: Record<string, Uint8Array>;
  try {
    zip = unzipSync(pkg);
  } catch {
    throw new Error('File không phải gói .qtpkg hợp lệ.');
  }
  return writeProjectFiles(
    Object.entries(zip).map(([rel, data]) => [rel, async () => strFromU8(data)]),
    vault,
    progress,
  );
}

// ---------- TXT ----------

async function exportTxt(store: ProjectStore, opt: ExportOptions, getText: TextGetter, progress?: Progress): Promise<Uint8Array> {
  const files: Zippable = {};
  await eachChapter(store, opt.chapters, progress, (ch) => {
    for (const layer of opt.layers) {
      const paras = ch.segs.map((s) => getText(ch, s, layer)).filter(Boolean);
      if (paras.length) files[`${safeName(layerName(store, layer))}/chuong_${pad(ch.id, 3)}.txt`] = utf8(paras.join('\n\n') + '\n');
    }
  });
  if (opt.glossary) {
    files['tu-dien.md'] = utf8(glossaryMarkdown(store));
    files['so-tay.csv'] = utf8('﻿' + notesCsv(store.glossary));
  }
  return zipSync(files, { level: 6 });
}

function charName(store: ProjectStore, id: string): string {
  return store.chars.find((c) => c.id === id)?.vi ?? id;
}

// ---------- Sổ tay từ điển ----------

export const NOTE_COLUMNS: Array<[string, string]> = [
  ['source', 'Cụm gốc'],
  ['retained', 'Tiếng Việt'],
  ['hv', 'Hán Việt'],
  ['kind', 'Loại'],
  ['meaning', 'Nghĩa'],
  ['context', 'Trong truyện'],
  ['note', 'Ghi chú'],
  ['tags', 'Thẻ'],
  ['refs', 'Nhắc tới ở'],
  ['use', 'Dùng khi dịch'],
  ['components', 'Thành tố'],
  ['plain_vi', 'Diễn đạt dễ hiểu'],
  ['recommendation', 'Đề xuất'],
];

export function refsText(g: GlossaryEntry): string {
  const refs = g.refs?.length ? g.refs : g.chapter ? [{ ch: g.chapter }] : [];
  return refs.map((r) => (r.title ? r.title + ' ' : '') + 'ch.' + r.ch + (r.seg !== undefined ? '¶' + (r.seg + 1) : '')).join('; ');
}

export function noteCell(g: GlossaryEntry, key: string): string {
  if (key === 'refs') return refsText(g);
  if (key === 'tags') return (g.tags ?? []).join(', ');
  if (key === 'use') return g.use === 'name' ? 'name' : g.use === 'vp' ? 'vietphrase' : '';
  return String((g as unknown as Record<string, unknown>)[key] ?? '');
}

export const csvCell = (c: unknown) => `"${String(c ?? '').replace(/"/g, '""')}"`;

export function toCsv(rows: unknown[][]): string {
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function notesCsv(list: GlossaryEntry[]): string {
  return toCsv([NOTE_COLUMNS.map(([, h]) => h), ...list.map((g) => NOTE_COLUMNS.map(([k]) => noteCell(g, k)))]);
}

export function notesMarkdown(list: GlossaryEntry[]): string[] {
  const lines: string[] = [];
  for (const g of list) {
    lines.push(`### ${g.source} — ${g.retained}${g.kind ? ` · ${g.kind}` : ''}`);
    if (g.hv) lines.push(`- Hán Việt: ${g.hv}`);
    const where = refsText(g);
    if (where) lines.push(`- Nhắc tới ở: ${where}`);
    if (g.tags?.length) lines.push(`- Thẻ: ${g.tags.join(', ')}`);
    if (g.components) lines.push(`- Thành tố: ${g.components}`);
    if (g.meaning) lines.push(`- Nghĩa: ${g.meaning}`);
    if (g.context) lines.push(`- Trong truyện: ${g.context}`);
    if (g.plain_vi) lines.push(`- Diễn đạt dễ hiểu: ${g.plain_vi}`);
    if (g.recommendation) lines.push(`- Đề xuất: ${g.recommendation}`);
    if (g.note) lines.push(`- Ghi chú: ${g.note}`);
    lines.push('');
  }
  return lines;
}

export function glossaryMarkdown(store: ProjectStore): string {
  const lines: string[] = [`# Từ điển và chú thích — ${store.project.name}`, ''];
  lines.push('## Nhân vật', '', '| Chữ Hán | Tên Việt | Vai | Ngôi ba | Cách gọi khác |', '|---|---|---|---|---|');
  for (const c of store.chars) lines.push(`| ${c.zh.join(' / ')} | ${c.vi} | ${c.role} | ${c.third || '—'} | ${c.viAlt.join(', ')} |`);
  lines.push('', '## Xưng hô', '', '| Người nói → người nghe | Tự xưng | Gọi đối phương | Phạm vi | Ghi chú |', '|---|---|---|---|---|');
  for (const r of store.address)
    lines.push(`| ${charName(store, r.speaker)} → ${charName(store, r.listener)} | ${r.self || '—'} | ${r.other || '—'} | ${r.chFrom ?? ''}–${r.chTo ?? ''} | ${r.note ?? ''}${r.enabled ? '' : ' (tắt)'} |`);
  lines.push('', '## Tên riêng của truyện', '', '| Chữ Hán | Tiếng Việt |', '|---|---|');
  for (const [k, v] of store.names) lines.push(`| ${k} | ${v} |`);
  lines.push('', '## Sổ tay từ điển', '', ...notesMarkdown(store.glossary));
  return lines.join('\n');
}

// ---------- Markdown ----------

async function buildMarkdown(store: ProjectStore, opt: ExportOptions, getText: TextGetter, progress?: Progress): Promise<string> {
  const lines: string[] = [`# ${store.project.name}`, ''];
  await eachChapter(store, opt.chapters, progress, (ch) => {
    lines.push(`## ${ch.title}`, '');
    if (opt.mode === 'clean') {
      for (const s of ch.segs) {
        const t = getText(ch, s, opt.layers[0]);
        if (t) lines.push(t, '');
      }
      return;
    }
    ch.segs.forEach((s, i) => {
      const parts = opt.layers.map((l) => [l, getText(ch, s, l)] as const).filter(([, t]) => t);
      if (!parts.length) return;
      lines.push(`**[${i + 1}]**`);
      for (const [l, t] of parts) lines.push(`- *${layerName(store, l)}:* ${t.replace(/\n/g, ' ⏎ ')}`);
      if (s.note) lines.push(`- *Ghi chú:* ${s.note}`);
      lines.push('');
    });
  });
  if (opt.glossary) lines.push('---', '', glossaryMarkdown(store));
  return lines.join('\n');
}

// ---------- HTML ----------

async function buildHtml(store: ProjectStore, opt: ExportOptions, getText: TextGetter, progress?: Progress): Promise<string> {
  const layers = opt.mode === 'clean' ? opt.layers.slice(0, 1) : opt.layers;
  const gl = store.glossary.filter((g) => g.retained && g.retained.length >= 3);
  const glRe = gl.length
    ? new RegExp(gl.map((g) => g.retained.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|'), 'gi')
    : null;
  const glMap = new Map(gl.map((g) => [g.retained.toLowerCase(), g]));
  const mark = (text: string, isVi: boolean): string => {
    const e = esc(text).replace(/\n/g, '<br>');
    if (!glRe || !isVi || !opt.glossary) return e;
    return e.replace(glRe, (m) => {
      const g = glMap.get(m.toLowerCase());
      return g ? `<abbr title="${esc(`${g.source}: ${g.meaning ?? ''}${g.context ? ' — ' + g.context : ''}`)}">${m}</abbr>` : m;
    });
  };
  const body: string[] = [];
  const nav: string[] = [];
  await eachChapter(store, opt.chapters, progress, (ch) => {
    nav.push(`<a href="#c${ch.id}">${esc(ch.title)}</a>`);
    body.push(`<h2 id="c${ch.id}">${esc(ch.title)}</h2>`);
    if (layers.length === 1) {
      for (const s of ch.segs) {
        const t = getText(ch, s, layers[0]);
        if (t) body.push(`<p>${mark(t, layers[0] !== 'raw')}</p>`);
      }
      return;
    }
    body.push('<table><thead><tr><th class="n">#</th>' + layers.map((l, i) => `<th class="c${i}">${esc(layerName(store, l))}</th>`).join('') + '</tr></thead><tbody>');
    ch.segs.forEach((s, i) => {
      const cells = layers.map((l, k) => `<td class="c${k}${l === 'raw' ? ' zh' : ''}">${mark(getText(ch, s, l), l !== 'raw')}${k === layers.length - 1 && s.note ? `<div class="note">${esc(s.note)}</div>` : ''}</td>`);
      body.push(`<tr><td class="n">${i + 1}</td>${cells.join('')}</tr>`);
    });
    body.push('</tbody></table>');
  });
  const head: string[] = [`<h1>${esc(store.project.name)}</h1>`];
  if (layers.length > 1) head.push(`<div class="bar">${layers.map((l, i) => `<label><input type="checkbox" checked data-col="${i}"> ${esc(layerName(store, l))}</label>`).join('')}</div>`);
  head.push(`<nav>${nav.join(' · ')}</nav>`);
  if (opt.glossary) {
    body.push('<h2 id="glossary">Từ điển và chú thích</h2>');
    body.push('<h3>Nhân vật</h3><table><thead><tr><th>Chữ Hán</th><th>Tên Việt</th><th>Vai</th><th>Ngôi ba</th></tr></thead><tbody>');
    for (const c of store.chars) body.push(`<tr><td class="zh">${esc(c.zh.join(' / '))}</td><td>${esc(c.vi)}</td><td>${esc(c.role)}</td><td>${esc(c.third || '—')}</td></tr>`);
    body.push('</tbody></table><h3>Xưng hô</h3><table><thead><tr><th>Người nói → người nghe</th><th>Tự xưng</th><th>Gọi đối phương</th><th>Ghi chú</th></tr></thead><tbody>');
    for (const r of store.address) body.push(`<tr><td>${esc(charName(store, r.speaker))} → ${esc(charName(store, r.listener))}</td><td>${esc(r.self || '—')}</td><td>${esc(r.other || '—')}</td><td>${esc(r.note ?? '')}</td></tr>`);
    body.push('</tbody></table><h3>Tên riêng</h3><table><thead><tr><th>Chữ Hán</th><th>Tiếng Việt</th></tr></thead><tbody>');
    for (const [k, v] of store.names) body.push(`<tr><td class="zh">${esc(k)}</td><td>${esc(v)}</td></tr>`);
    body.push('</tbody></table><h3>Sổ tay từ điển</h3><table><thead><tr><th>Cụm gốc</th><th>Tiếng Việt</th><th>Loại</th><th>Nghĩa</th><th>Trong truyện</th><th>Nhắc tới ở</th><th>Ghi chú</th></tr></thead><tbody>');
    for (const g of store.glossary)
      body.push(`<tr><td class="zh">${esc(g.source)}</td><td>${esc(g.retained)}</td><td>${esc(g.kind ?? '')}</td><td>${esc([g.components, g.meaning].filter(Boolean).join(' — '))}</td><td>${esc(g.context ?? '')}</td><td>${esc(refsText(g))}</td><td>${esc([g.plain_vi, g.recommendation, g.note].filter(Boolean).join(' · '))}</td></tr>`);
    body.push('</tbody></table>');
  }
  return `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(store.project.name)}</title>
<style>
:root{--bg:#fbfaf7;--fg:#1f2328;--mut:#6b7280;--line:#e2ded5;--head:#f1eee7;--acc:#8a4b2a}
@media (prefers-color-scheme:dark){:root{--bg:#17181a;--fg:#e6e3dc;--mut:#9aa0a6;--line:#2c2e33;--head:#202226;--acc:#d9a071}}
body{background:var(--bg);color:var(--fg);font:16px/1.65 "Segoe UI",system-ui,sans-serif;margin:0;padding:24px 16px}
h1,h2,h3{font-family:Georgia,"Times New Roman",serif}h2{margin-top:2.2em;border-bottom:1px solid var(--line);padding-bottom:.2em}
p{max-width:46em;margin:.7em auto}nav{font-size:13px;color:var(--mut);max-height:7em;overflow:auto}nav a{color:var(--acc);text-decoration:none}
table{border-collapse:collapse;width:100%;table-layout:fixed;margin:1em 0}th,td{border:1px solid var(--line);padding:6px 9px;vertical-align:top;text-align:left;overflow-wrap:anywhere}
th{background:var(--head);position:sticky;top:0;font-size:13px}.n{width:3em;color:var(--mut);font-size:12px;text-align:right}
.zh{font-family:"Microsoft YaHei","Noto Sans SC",sans-serif}.note{margin-top:.4em;font-size:13px;color:var(--acc)}
abbr{text-decoration:underline dotted var(--acc);cursor:help}.bar{position:sticky;top:0;background:var(--bg);padding:6px 0;z-index:2;font-size:14px}.bar label{margin-right:14px}
</style></head><body>
${head.join('\n')}
${body.join('\n')}
<script>
document.querySelectorAll('.bar input').forEach(function(cb){cb.addEventListener('change',function(){
  var c=cb.dataset.col;document.querySelectorAll('.c'+c).forEach(function(el){el.style.display=cb.checked?'':'none'});});});
</script></body></html>`;
}

// ---------- XLSX ----------

export async function loadExcel(): Promise<typeof import('exceljs')> {
  const mod: any = await import('exceljs');
  return mod.Workbook ? mod : mod.default;
}

type Sheet = import('exceljs').Worksheet;
type Book = import('exceljs').Workbook;

export function addCharSheets(wb: Book, store: ProjectStore) {
  const c = wb.addWorksheet('Nhân vật', { views: [{ state: 'frozen', ySplit: 1 }] });
  c.columns = [
    { header: 'Tên Việt', key: 'vi', width: 22 },
    { header: 'Trong raw', key: 'zh', width: 30 },
    { header: 'Cách gọi khác', key: 'alt', width: 30 },
    { header: 'Vai', key: 'role', width: 10 },
    { header: 'Ngôi ba', key: 'third', width: 10 },
    { header: 'Màu', key: 'color', width: 10 },
    { header: 'Ghi chú', key: 'note', width: 30 },
  ];
  for (const ch of store.chars) c.addRow({ vi: ch.vi, zh: ch.zh.join('，'), alt: ch.viAlt.join(', '), role: ch.role, third: ch.third, color: ch.color ?? '', note: ch.note ?? '' });
  c.getRow(1).font = { bold: true };
  const a = wb.addWorksheet('Xưng hô', { views: [{ state: 'frozen', ySplit: 1 }] });
  a.columns = [
    { header: 'Người nói', key: 'sp', width: 20 },
    { header: 'Người nghe', key: 'li', width: 20 },
    { header: 'Tự xưng', key: 'self', width: 12 },
    { header: 'Gọi đối phương', key: 'other', width: 16 },
    { header: 'Từ cần đổi (tự xưng)', key: 'selfFrom', width: 20 },
    { header: 'Từ cần đổi (gọi)', key: 'otherFrom', width: 20 },
    { header: 'Từ chương', key: 'from', width: 10 },
    { header: 'Đến chương', key: 'to', width: 10 },
    { header: 'Đang bật', key: 'on', width: 9 },
    { header: 'Ghi chú', key: 'note', width: 50 },
  ];
  for (const r of store.address)
    a.addRow({ sp: charName(store, r.speaker), li: charName(store, r.listener), self: r.self, other: r.other, selfFrom: r.selfFrom.join(', '), otherFrom: r.otherFrom.join(', '), from: r.chFrom ?? '', to: r.chTo ?? '', on: r.enabled ? 'có' : 'không', note: r.note ?? '' });
  a.getRow(1).font = { bold: true };
}

export function addNameSheets(wb: Book, store: ProjectStore) {
  const add = (title: string, map: Map<string, string>) => {
    const nm = wb.addWorksheet(title, { views: [{ state: 'frozen', ySplit: 1 }] });
    nm.columns = [
      { header: 'Chữ Hán', key: 'k', width: 22 },
      { header: 'Tiếng Việt', key: 'v', width: 36 },
    ];
    for (const [k, v] of map) nm.addRow({ k, v });
    nm.getRow(1).font = { bold: true };
  };
  add('Tên riêng', store.names);
  add('VietPhrase', store.vp);
}

export function addNoteSheet(wb: Book, title: string, list: GlossaryEntry[]): Sheet {
  const g = wb.addWorksheet(title, { views: [{ state: 'frozen', ySplit: 1 }] });
  g.columns = NOTE_COLUMNS.map(([k, h]) => ({ header: h, key: k, width: k === 'meaning' || k === 'context' || k === 'note' ? 40 : 20 }));
  for (const e of list) g.addRow(Object.fromEntries(NOTE_COLUMNS.map(([k]) => [k, noteCell(e, k)])));
  g.getRow(1).font = { bold: true };
  g.eachRow((row, n) => {
    if (n > 1) row.alignment = { wrapText: true, vertical: 'top' };
  });
  return g;
}

export async function bookBytes(wb: Book): Promise<Uint8Array> {
  return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

async function buildXlsx(store: ProjectStore, opt: ExportOptions, getText: TextGetter, progress?: Progress): Promise<Uint8Array> {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Đoạn', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'Chương', key: 'ch', width: 8 },
    { header: 'Đoạn', key: 'seg', width: 7 },
    ...opt.layers.map((l) => ({ header: layerName(store, l), key: 'l_' + l, width: 60 })),
    { header: 'Trạng thái', key: 'st', width: 11 },
    { header: 'Ghi chú', key: 'note', width: 30 },
  ];
  await eachChapter(store, opt.chapters, progress, (ch) => {
    ch.segs.forEach((s, i) => {
      const row: Record<string, unknown> = { ch: ch.id, seg: i + 1, st: STATUS[s.st ?? 0], note: s.note ?? '' };
      for (const l of opt.layers) row['l_' + l] = getText(ch, s, l);
      ws.addRow(row);
    });
  });
  ws.getRow(1).font = { bold: true };
  ws.eachRow((row, n) => {
    if (n > 1) row.alignment = { wrapText: true, vertical: 'top' };
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columnCount } };
  if (opt.glossary) {
    addNoteSheet(wb, 'Sổ tay', store.glossary);
    addCharSheets(wb, store);
    addNameSheets(wb, store);
  }
  return bookBytes(wb);
}

// ---------- DOCX ----------

async function buildDocx(store: ProjectStore, opt: ExportOptions, getText: TextGetter, progress?: Progress): Promise<Uint8Array> {
  const docx = await import('docx');
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, PageOrientation } = docx;
  const layers = opt.mode === 'clean' ? opt.layers.slice(0, 1) : opt.layers;
  const children: any[] = [];
  const zhFont = 'Microsoft YaHei';
  const cell = (text: string, o: { bold?: boolean; zh?: boolean; width?: number; size?: number } = {}) =>
    new TableCell({
      width: o.width ? { size: o.width, type: WidthType.PERCENTAGE } : undefined,
      children: (text || '').split('\n').map(
        (line) =>
          new Paragraph({
            children: [new TextRun({ text: line, bold: o.bold, size: o.size ?? 20, font: o.zh ? { name: zhFont, eastAsia: zhFont } : undefined })],
          }),
      ),
    });
  const table = (head: string[], rows: string[][], zhCols: number[] = [], widths?: number[]) =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({ tableHeader: true, children: head.map((h, i) => cell(h, { bold: true, width: widths?.[i] })) }),
        ...rows.map((r) => new TableRow({ children: r.map((c, i) => cell(c, { zh: zhCols.includes(i), width: widths?.[i] })) })),
      ],
    });

  children.push(new Paragraph({ text: store.project.name, heading: HeadingLevel.TITLE }));
  await eachChapter(store, opt.chapters, progress, (ch) => {
    children.push(new Paragraph({ text: ch.title, heading: HeadingLevel.HEADING_1, pageBreakBefore: opt.mode === 'clean' }));
    if (layers.length === 1) {
      for (const s of ch.segs) {
        const t = getText(ch, s, layers[0]);
        if (!t) continue;
        for (const line of t.split('\n')) children.push(new Paragraph({ children: [new TextRun({ text: line, size: 24 })], spacing: { after: 160 } }));
      }
      return;
    }
    const hasNotes = ch.segs.some((s) => s.note);
    const head = ['#', ...layers.map((l) => layerName(store, l)), ...(hasNotes ? ['Ghi chú'] : [])];
    const colW = Math.floor(96 / (layers.length + (hasNotes ? 0.5 : 0)));
    const widths = [4, ...layers.map(() => colW), ...(hasNotes ? [Math.floor(colW / 2)] : [])];
    const rows = ch.segs.map((s, i) => [String(i + 1), ...layers.map((l) => getText(ch, s, l)), ...(hasNotes ? [s.note ?? ''] : [])]);
    children.push(table(head, rows, layers.map((l, i) => (l === 'raw' ? i + 1 : -1)).filter((i) => i > 0), widths));
  });
  if (opt.glossary) {
    children.push(new Paragraph({ text: 'Từ điển và chú thích', heading: HeadingLevel.HEADING_1, pageBreakBefore: true }));
    children.push(new Paragraph({ text: 'Nhân vật', heading: HeadingLevel.HEADING_2 }));
    children.push(table(['Chữ Hán', 'Tên Việt', 'Vai', 'Ngôi ba', 'Cách gọi khác'], store.chars.map((c) => [c.zh.join(' / '), c.vi, c.role, c.third || '—', c.viAlt.join(', ')]), [0]));
    children.push(new Paragraph({ text: 'Xưng hô', heading: HeadingLevel.HEADING_2 }));
    children.push(table(['Người nói → người nghe', 'Tự xưng', 'Gọi đối phương', 'Ghi chú'], store.address.map((r) => [`${charName(store, r.speaker)} → ${charName(store, r.listener)}`, r.self || '—', r.other || '—', (r.note ?? '') + (r.enabled ? '' : ' (tắt)')])));
    children.push(new Paragraph({ text: 'Tên riêng', heading: HeadingLevel.HEADING_2 }));
    children.push(table(['Chữ Hán', 'Tiếng Việt'], [...store.names.entries()].map(([k, v]) => [k, v]), [0]));
    if (store.glossary.length) {
      children.push(new Paragraph({ text: 'Sổ tay từ điển', heading: HeadingLevel.HEADING_2 }));
      children.push(
        table(
          ['Cụm gốc', 'Tiếng Việt', 'Nghĩa', 'Trong truyện', 'Nhắc tới ở', 'Ghi chú'],
          store.glossary.map((g) => [g.source, g.retained, [g.components, g.meaning].filter(Boolean).join(' — '), g.context ?? '', refsText(g), [g.plain_vi, g.recommendation, g.note].filter(Boolean).join(' · ')]),
          [0],
        ),
      );
    }
  }
  const doc = new Document({
    creator: 'Truyện Studio',
    title: store.project.name,
    sections: [
      {
        properties: layers.length > 1 ? { page: { size: { orientation: PageOrientation.LANDSCAPE } } } : {},
        children,
      },
    ],
  });
  return new Uint8Array(await Packer.toArrayBuffer(doc));
}
