// Nhập bảng tên / nhân vật / xưng hô / sổ tay từ Excel, CSV hoặc dán từ bảng tính:
// đoán loại bảng, đoán cột, chuyển dòng thành dữ liệu và gộp với dữ liệu đang có.
import { hasForeign } from '../lang/lang';
import { stripDiacritics } from '../text';
import type { AddressRule, Character, GlossaryEntry, NoteRef } from '../types';

export interface Table {
  name: string;
  rows: string[][];
}

export type TableKind = 'names' | 'vp' | 'chars' | 'address' | 'notes';
export type MergeMode = 'merge' | 'add' | 'replace';

export const KIND_LABEL: Record<TableKind, string> = {
  names: 'Tên riêng (Names)',
  vp: 'VietPhrase của truyện',
  chars: 'Nhân vật',
  address: 'Xưng hô',
  notes: 'Sổ tay từ điển',
};

/** Đọc CSV/TSV: tự nhận dấu phân cách (tab, chấm phẩy, phẩy), hỗ trợ ô có ngoặc kép và xuống dòng. */
export function parseCsv(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const firstLine = text.slice(0, text.search(/\r?\n/) < 0 ? text.length : text.search(/\r?\n/));
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const delim = count('\t') ? '\t' : count(';') > count(',') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delim) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''));
}

interface FieldDef {
  key: string;
  label: string;
  /** Khớp trên tiêu đề cột đã bỏ dấu, viết thường. */
  alias: RegExp;
  required?: boolean;
}

// Trường đặc thù đứng trước để không bị trường chung "ăn" mất cột.
export const FIELDS: Record<TableKind, FieldDef[]> = {
  names: [
    { key: 'zh', label: 'Bản gốc', alias: /han|trung|zh|chinese|raw|goc|nguon|source|key|khoa/, required: true },
    { key: 'vi', label: 'Tiếng Việt', alias: /viet|\bvi\b|nghia|dich|value|ten/, required: true },
  ],
  vp: [
    { key: 'zh', label: 'Bản gốc', alias: /han|trung|zh|chinese|raw|goc|nguon|source|key|khoa/, required: true },
    { key: 'vi', label: 'Tiếng Việt', alias: /viet|\bvi\b|nghia|dich|value/, required: true },
  ],
  chars: [
    { key: 'alt', label: 'Cách gọi khác', alias: /goi khac|khac|alias|\balt/ },
    { key: 'third', label: 'Ngôi ba', alias: /ngoi|third|dai tu/ },
    { key: 'role', label: 'Vai', alias: /\bvai|role/ },
    { key: 'color', label: 'Màu', alias: /\bmau|color/ },
    { key: 'note', label: 'Ghi chú', alias: /ghi chu|note|mo ta/ },
    { key: 'zh', label: 'Trong raw', alias: /raw|han|trung|zh|chinese|goc/, required: true },
    { key: 'vi', label: 'Tên Việt', alias: /ten|name|viet/, required: true },
  ],
  address: [
    { key: 'selfFrom', label: 'Từ cần đổi (tự xưng)', alias: /can doi.*tu xung|selffrom/ },
    { key: 'otherFrom', label: 'Từ cần đổi (gọi)', alias: /can doi|otherfrom/ },
    { key: 'speaker', label: 'Người nói', alias: /nguoi noi|speaker/, required: true },
    { key: 'listener', label: 'Người nghe', alias: /nguoi nghe|listener/, required: true },
    { key: 'self', label: 'Tự xưng', alias: /tu xung|\bself/ },
    { key: 'other', label: 'Gọi đối phương', alias: /goi|other/ },
    { key: 'chFrom', label: 'Từ chương', alias: /tu chuong|\bfrom/ },
    { key: 'chTo', label: 'Đến chương', alias: /den chuong|\bto\b/ },
    { key: 'enabled', label: 'Đang bật', alias: /\bbat|enabled|\bon\b/ },
    { key: 'note', label: 'Ghi chú', alias: /ghi chu|note/ },
  ],
  notes: [
    { key: 'hv', label: 'Hán Việt', alias: /han viet|\bhv\b|phien am/ },
    { key: 'plain_vi', label: 'Diễn đạt dễ hiểu', alias: /de hieu|plain/ },
    { key: 'recommendation', label: 'Đề xuất', alias: /de xuat|recommend/ },
    { key: 'components', label: 'Thành tố', alias: /thanh to|component/ },
    { key: 'use', label: 'Dùng khi dịch', alias: /dung khi dich|\buse/ },
    { key: 'refs', label: 'Nhắc tới ở', alias: /nhac toi|chuong|\bref|vi tri/ },
    { key: 'tags', label: 'Thẻ', alias: /\bthe\b|tag/ },
    { key: 'kind', label: 'Loại', alias: /loai|kind|type/ },
    { key: 'context', label: 'Trong truyện', alias: /trong truyen|context|ngu canh/ },
    { key: 'note', label: 'Ghi chú', alias: /ghi chu|note/ },
    { key: 'meaning', label: 'Nghĩa', alias: /nghia|meaning|giai thich/ },
    { key: 'source', label: 'Cụm gốc', alias: /goc|han|trung|nguon|source|term|\btu\b/, required: true },
    { key: 'retained', label: 'Tiếng Việt', alias: /viet|retained|dich|giu lai/ },
  ],
};

const norm = (s: string) => stripDiacritics(String(s ?? '')).toLowerCase().replace(/đ/g, 'd').replace(/\s+/g, ' ').trim();

/** Đoán cột cho từng trường. Trả về -1 cho trường không tìm thấy. */
export function guessColumns(kind: TableKind, header: string[]): Record<string, number> {
  const cols: Record<string, number> = {};
  const used = new Set<number>();
  const h = header.map(norm);
  for (const f of FIELDS[kind]) {
    const i = h.findIndex((x, n) => !used.has(n) && x && f.alias.test(x));
    cols[f.key] = i;
    if (i >= 0) used.add(i);
  }
  return cols;
}

/** Dòng đầu có phải tiêu đề không: không có chữ Hán/Hàn và khớp được ít nhất một trường bắt buộc. */
export function looksLikeHeader(kind: TableKind, row: string[]): boolean {
  if (!row.length || row.some((c) => hasForeign(c))) return false;
  const cols = guessColumns(kind, row);
  return FIELDS[kind].some((f) => f.required && cols[f.key] >= 0);
}

/** Bảng không có tiêu đề: gán cột theo thứ tự quen thuộc. */
export function defaultColumns(kind: TableKind, width: number): Record<string, number> {
  const order: Record<TableKind, string[]> = {
    names: ['zh', 'vi'],
    vp: ['zh', 'vi'],
    chars: ['vi', 'zh', 'alt', 'role', 'third', 'color', 'note'],
    address: ['speaker', 'listener', 'self', 'other', 'selfFrom', 'otherFrom', 'chFrom', 'chTo', 'enabled', 'note'],
    notes: ['source', 'retained', 'hv', 'kind', 'meaning', 'context', 'note', 'tags', 'refs', 'use'],
  };
  const cols: Record<string, number> = {};
  for (const f of FIELDS[kind]) cols[f.key] = -1;
  order[kind].forEach((k, i) => (cols[k] = i < width ? i : -1));
  // Bảng tên không tiêu đề nhưng cột đầu là tiếng Việt: đảo lại.
  return cols;
}

export function guessKind(name: string, header: string[]): TableKind {
  const n = norm(name);
  if (/nhan vat|char/.test(n)) return 'chars';
  if (/xung ho|address/.test(n)) return 'address';
  if (/so tay|chu thich|gloss|note|tu dien ca nhan/.test(n)) return 'notes';
  if (/vietphrase|\bvp\b/.test(n)) return 'vp';
  if (/ten rieng|names?\b|bang ten/.test(n)) return 'names';
  const h = header.map(norm);
  const has = (re: RegExp) => h.some((x) => re.test(x));
  if (has(/nguoi noi|speaker/) && has(/nguoi nghe|listener/)) return 'address';
  if (has(/ngoi|third|\bvai|role/)) return 'chars';
  if (has(/nghia|meaning|loai|kind|ghi chu|note/)) return 'notes';
  return 'names';
}

const cell = (row: string[], i: number | undefined) => (i === undefined || i < 0 ? '' : String(row[i] ?? '').trim());
const split = (s: string) => s.split(/[,，;；、/\n]/).map((x) => x.trim()).filter(Boolean);
const key = (s: string) => norm(s);

export interface Converted<T> {
  items: T[];
  warnings: string[];
}

export function rowsToPairs(rows: string[][], cols: Record<string, number>): Converted<[string, string]> {
  const items: Array<[string, string]> = [];
  const warnings: string[] = [];
  rows.forEach((r, n) => {
    let zh = cell(r, cols.zh);
    let vi = cell(r, cols.vi);
    // Người dùng hay để cột Việt trước cột gốc: tự đảo.
    if (!hasForeign(zh) && hasForeign(vi)) [zh, vi] = [vi, zh];
    // Dòng kiểu QT "沈辞秋=Thẩm Từ Thu" nằm gọn trong một ô.
    if (zh.includes('=') && !vi) [zh, vi] = [zh.slice(0, zh.indexOf('=')).trim(), zh.slice(zh.indexOf('=') + 1).trim()];
    if (!zh && !vi) return;
    if (!zh || !vi) return void warnings.push(`Dòng ${n + 1}: thiếu ${zh ? 'tiếng Việt' : 'cụm gốc'} — bỏ qua.`);
    items.push([zh, vi]);
  });
  return { items, warnings };
}

const COLORS = ['#b0432f', '#2f6f8f', '#5b7a2a', '#8a5aa8', '#b07a1e', '#3d8a7a', '#a34a6f', '#56627a'];

export function rowsToChars(rows: string[][], cols: Record<string, number>): Converted<Character> {
  const items: Character[] = [];
  const warnings: string[] = [];
  rows.forEach((r, n) => {
    let vi = cell(r, cols.vi);
    let zhText = cell(r, cols.zh);
    if (!hasForeign(zhText) && hasForeign(vi)) [vi, zhText] = [zhText, vi];
    const all = split(zhText);
    const zh = all.some(hasForeign) ? all.filter(hasForeign) : all;
    if (!vi && !zh.length) return;
    if (!vi || !zh.length) return void warnings.push(`Dòng ${n + 1}: nhân vật cần cả tên Việt lẫn tên trong raw — bỏ qua.`);
    const color = cell(r, cols.color);
    items.push({
      id: 'c' + Date.now().toString(36) + n.toString(36),
      zh,
      vi,
      viAlt: split(cell(r, cols.alt)),
      role: cell(r, cols.role) || 'phụ',
      third: cell(r, cols.third).replace(/^[—-]$/, ''),
      color: /^#[0-9a-f]{6}$/i.test(color) ? color : undefined,
      note: cell(r, cols.note) || undefined,
    });
  });
  return { items, warnings };
}

export function rowsToAddress(rows: string[][], cols: Record<string, number>, chars: Character[]): Converted<AddressRule> {
  const items: AddressRule[] = [];
  const warnings: string[] = [];
  const find = (name: string) => chars.find((c) => key(c.vi) === key(name) || c.zh.includes(name) || c.viAlt.some((a) => key(a) === key(name)))?.id;
  rows.forEach((r, n) => {
    const sp = cell(r, cols.speaker);
    const li = cell(r, cols.listener);
    if (!sp && !li) return;
    const speaker = find(sp);
    const listener = find(li);
    if (!speaker || !listener) return void warnings.push(`Dòng ${n + 1}: không tìm thấy nhân vật “${!speaker ? sp : li}” — hãy nhập bảng nhân vật trước.`);
    const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : undefined);
    const on = norm(cell(r, cols.enabled));
    items.push({
      id: 'r' + Date.now().toString(36) + n.toString(36),
      speaker,
      listener,
      self: cell(r, cols.self).replace(/^[—-]$/, ''),
      other: cell(r, cols.other).replace(/^[—-]$/, ''),
      selfFrom: split(cell(r, cols.selfFrom)),
      otherFrom: split(cell(r, cols.otherFrom)),
      chFrom: num(cell(r, cols.chFrom)),
      chTo: num(cell(r, cols.chTo)),
      note: cell(r, cols.note) || undefined,
      enabled: !/^(khong|no|0|false|tat|off)$/.test(on),
    });
  });
  return { items, warnings };
}

/** "ch.59¶12; ch.60" hoặc "59, 60" → danh sách vị trí. */
export function parseRefs(text: string): NoteRef[] {
  const refs: NoteRef[] = [];
  for (const part of text.split(/[;,，；\n]/)) {
    const m = /(?:^|\s|\.)(\d+)\s*(?:[¶:#]\s*(\d+))?\s*$/.exec(part.trim());
    if (!m) continue;
    const title = part.trim().replace(/\s*(?:ch(?:ương|uong)?\.?\s*)?\d+\s*(?:[¶:#]\s*\d+)?\s*$/i, '').trim();
    refs.push({ ch: Number(m[1]), ...(m[2] ? { seg: Number(m[2]) - 1 } : {}), ...(title ? { title } : {}) });
  }
  return refs;
}

export function rowsToNotes(rows: string[][], cols: Record<string, number>): Converted<GlossaryEntry> {
  const items: GlossaryEntry[] = [];
  const warnings: string[] = [];
  const now = Date.now();
  rows.forEach((r, n) => {
    const source = cell(r, cols.source);
    if (!r.some((c) => String(c ?? '').trim())) return;
    if (!source) return void warnings.push(`Dòng ${n + 1}: thiếu cụm gốc — bỏ qua.`);
    const use = norm(cell(r, cols.use));
    const e: GlossaryEntry = { id: 'g' + now.toString(36) + n.toString(36), source, retained: cell(r, cols.retained), created: now, updated: now };
    for (const f of ['hv', 'kind', 'meaning', 'context', 'note', 'components', 'plain_vi', 'recommendation'] as const) {
      const v = cell(r, cols[f]);
      if (v) e[f] = v;
    }
    const tags = split(cell(r, cols.tags));
    if (tags.length) e.tags = tags;
    const refs = parseRefs(cell(r, cols.refs));
    if (refs.length) e.refs = refs;
    if (/^name|ten/.test(use)) e.use = 'name';
    else if (/^v/.test(use)) e.use = 'vp';
    items.push(e);
  });
  return { items, warnings };
}

export interface MergeStat {
  added: number;
  updated: number;
  same: number;
}

export function mergePairs(cur: Map<string, string>, incoming: Array<[string, string]>, mode: MergeMode): { map: Map<string, string>; stat: MergeStat } {
  const map = mode === 'replace' ? new Map<string, string>() : new Map(cur);
  const stat: MergeStat = { added: 0, updated: 0, same: 0 };
  for (const [k, v] of incoming) {
    const old = cur.get(k);
    if (old === undefined) stat.added++;
    else if (old === v) stat.same++;
    else if (mode === 'add') {
      stat.same++;
      continue;
    } else stat.updated++;
    map.set(k, v);
  }
  return { map, stat };
}

function mergeList<T extends { id: string }>(cur: T[], incoming: T[], mode: MergeMode, match: (a: T, b: T) => boolean, combine: (old: T, inc: T) => T): { list: T[]; stat: MergeStat } {
  const stat: MergeStat = { added: 0, updated: 0, same: 0 };
  const list = mode === 'replace' ? [] : cur.slice();
  for (const inc of incoming) {
    const i = (mode === 'replace' ? cur : list).findIndex((x) => match(x, inc));
    if (mode === 'replace') {
      // Giữ id cũ để các quy tắc xưng hô đang trỏ tới nhân vật không bị gãy.
      const old = i >= 0 ? cur[i] : undefined;
      const next = old ? { ...combine(old, inc), id: old.id } : inc;
      if (!old) stat.added++;
      else if (JSON.stringify(next) === JSON.stringify(old)) stat.same++;
      else stat.updated++;
      list.push(next);
      continue;
    }
    if (i < 0) {
      list.push(inc);
      stat.added++;
    } else if (mode === 'add') stat.same++;
    else {
      const next = combine(list[i], inc);
      if (JSON.stringify(next) === JSON.stringify(list[i])) stat.same++;
      else {
        list[i] = next;
        stat.updated++;
      }
    }
  }
  return { list, stat };
}

export function mergeChars(cur: Character[], incoming: Character[], mode: MergeMode) {
  return mergeList(
    cur,
    incoming,
    mode,
    (a, b) => key(a.vi) === key(b.vi) || a.zh.some((z) => b.zh.includes(z)),
    (old, inc) => ({
      ...old,
      vi: inc.vi || old.vi,
      zh: inc.zh.length ? [...inc.zh, ...old.zh.filter((z) => !inc.zh.includes(z))] : old.zh,
      viAlt: inc.viAlt.length ? [...inc.viAlt, ...old.viAlt.filter((z) => !inc.viAlt.includes(z))] : old.viAlt,
      role: inc.role && inc.role !== 'phụ' ? inc.role : old.role,
      third: inc.third || old.third,
      color: inc.color ?? old.color,
      note: inc.note ?? old.note,
    }),
  );
}

export function mergeAddress(cur: AddressRule[], incoming: AddressRule[], mode: MergeMode) {
  return mergeList(
    cur,
    incoming,
    mode,
    (a, b) => a.speaker === b.speaker && a.listener === b.listener && (a.chFrom ?? 0) === (b.chFrom ?? 0),
    (old, inc) => ({ ...old, ...inc, id: old.id }),
  );
}

export function mergeNotes(cur: GlossaryEntry[], incoming: GlossaryEntry[], mode: MergeMode) {
  return mergeList(
    cur,
    incoming,
    mode,
    (a, b) => key(a.source) === key(b.source),
    (old, inc) => {
      const next: GlossaryEntry = { ...old };
      for (const [k, v] of Object.entries(inc)) {
        if (k === 'id' || k === 'created' || k === 'updated') continue;
        if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) continue;
        (next as unknown as Record<string, unknown>)[k] = v;
      }
      if (JSON.stringify({ ...next, updated: 0 }) !== JSON.stringify({ ...old, updated: 0 })) next.updated = Date.now();
      return next;
    },
  );
}
