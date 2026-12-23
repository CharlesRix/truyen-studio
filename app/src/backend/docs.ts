// Đọc văn bản thuần từ txt / md / docx / doc. Không phụ thuộc Node nên chạy được trong Web Worker.
import { strFromU8, unzipSync } from 'fflate';
import { chapterNoFromName } from '../core/import/chapters';
import { decodeText } from '../core/import/decode';

/** Một file đầu vào: tên (có thể kèm thư mục) và hàm đọc nội dung khi cần. */
export interface Src {
  name: string;
  bytes(): Promise<Uint8Array>;
}

export function memSrc(name: string, data: Uint8Array | string): Src {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  return { name, bytes: async () => bytes };
}

export const baseName = (p: string) => p.replace(/\\/g, '/').split('/').pop() ?? p;
export const extOf = (p: string) => (/\.[^./\\]+$/.exec(p)?.[0] ?? '').toLowerCase();
export const stem = (p: string) => baseName(p).replace(/\.[^.]+$/, '');

const DOC_EXT = new Set(['.txt', '.docx', '.doc', '.md']);
export const isDocName = (name: string) => DOC_EXT.has(extOf(name)) && !baseName(name).startsWith('~$');

function xmlText(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&');
}

/** Lấy văn bản từ word/document.xml của file .docx: mỗi đoạn <w:p> thành một dòng. */
export function docxToText(data: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, { filter: (f) => f.name === 'word/document.xml' });
  } catch {
    throw new Error('File .docx hỏng hoặc không đúng định dạng.');
  }
  const doc = files['word/document.xml'];
  if (!doc) throw new Error('File .docx không có nội dung (thiếu word/document.xml).');
  const xml = strFromU8(doc);
  const out: string[] = [];
  const paraRe = /<w:p[ >][\s\S]*?<\/w:p>/g;
  const partRe = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:(?:br|cr)(?:\s[^>]*)?\/>/g;
  for (const para of xml.match(paraRe) ?? []) {
    let line = '';
    let m: RegExpExecArray | null;
    partRe.lastIndex = 0;
    while ((m = partRe.exec(para))) {
      if (m[1] !== undefined) line += xmlText(m[1]);
      else if (m[0].startsWith('<w:tab')) line += '\t';
      else line += '\n';
    }
    out.push(line);
  }
  return out.join('\n');
}

/**
 * Lấy văn bản phần thân của file .doc (Word 97–2003): đọc bảng "piece table" trong
 * luồng WordDocument / Table của tệp OLE.
 */
export async function docToText(data: Uint8Array): Promise<string> {
  const CFB = (await import('cfb')).default ?? (await import('cfb'));
  let cfb: any;
  try {
    cfb = (CFB as any).read(data, { type: 'array' });
  } catch {
    throw new Error('Không đọc được file .doc (không phải tệp Word 97–2003).');
  }
  const stream = (name: string): Uint8Array | null => {
    const e = (CFB as any).find(cfb, name) ?? (CFB as any).find(cfb, '/' + name);
    return e?.content ? Uint8Array.from(e.content as ArrayLike<number>) : null;
  };
  const wd = stream('WordDocument');
  if (!wd || wd.length < 0x1aa) throw new Error('File .doc không có luồng WordDocument.');
  const dv = new DataView(wd.buffer, wd.byteOffset, wd.byteLength);
  if (dv.getUint16(0, true) !== 0xa5ec) throw new Error('File .doc không đúng định dạng Word 97–2003.');
  const flags = dv.getUint16(0x0a, true);
  if (flags & 0x0100) throw new Error('File .doc có mật khẩu — hãy mở bằng Word và lưu lại thành .docx.');
  const table = stream(flags & 0x0200 ? '1Table' : '0Table');
  if (!table) throw new Error('File .doc thiếu luồng Table.');
  const ccpText = dv.getInt32(0x4c, true);
  const fcClx = dv.getUint32(0x1a2, true);
  const lcbClx = dv.getUint32(0x1a6, true);
  const tv = new DataView(table.buffer, table.byteOffset, table.byteLength);
  // Clx = các Prc (0x01) rồi tới Pcdt (0x02) chứa PlcPcd.
  let pos = fcClx;
  const end = Math.min(table.length, fcClx + lcbClx);
  while (pos < end && table[pos] === 0x01) pos += 3 + tv.getUint16(pos + 1, true);
  if (pos >= end || table[pos] !== 0x02) throw new Error('File .doc hỏng bảng văn bản.');
  const lcb = tv.getUint32(pos + 1, true);
  const plc = pos + 5;
  const n = Math.floor((lcb - 4) / 12);
  const latin = new TextDecoder('windows-1252');
  const wide = new TextDecoder('utf-16le');
  let text = '';
  for (let i = 0; i < n && text.length < ccpText; i++) {
    const cpStart = tv.getUint32(plc + i * 4, true);
    const cpEnd = tv.getUint32(plc + (i + 1) * 4, true);
    const fc = tv.getUint32(plc + (n + 1) * 4 + i * 8 + 2, true);
    const count = Math.max(0, cpEnd - cpStart);
    if (fc & 0x40000000) {
      const off = (fc & 0x3fffffff) >>> 1;
      text += latin.decode(wd.subarray(off, off + count));
    } else {
      const off = fc & 0x3fffffff;
      text += wide.decode(wd.subarray(off, off + count * 2));
    }
  }
  text = text.slice(0, ccpText);
  return text
    .replace(/\x13[^\x14\x15]*\x14/g, '') // mã trường (giữ phần kết quả)
    .replace(/[\x13\x15\x01\x02\x05\x08]/g, '')
    .replace(/[\r\x07\x0c]/g, '\n')
    .replace(/\x0b/g, '\n')
    .replace(/\x1e/g, '-')
    .replace(/\x1f/g, '')
    .replace(/\xa0/g, ' ');
}

export async function readDocument(src: Src): Promise<string> {
  const ext = extOf(src.name);
  const data = await src.bytes();
  if (ext === '.docx') return docxToText(data);
  if (ext === '.doc') {
    // Nhiều file .doc thực chất là docx hoặc văn bản thuần đổi đuôi.
    if (data[0] === 0x50 && data[1] === 0x4b) return docxToText(data);
    if (data[0] !== 0xd0 || data[1] !== 0xcf) return decodeText(data).text;
    return docToText(data);
  }
  return decodeText(data).text;
}

export function sortDocs<T extends { name: string }>(list: T[]): T[] {
  return list.slice().sort((a, b) => {
    const na = chapterNoFromName(baseName(a.name));
    const nb = chapterNoFromName(baseName(b.name));
    return na !== null && nb !== null && na !== nb ? na - nb : a.name.localeCompare(b.name, 'vi', { numeric: true });
  });
}

/** Bung các file .zip thành từng file bên trong; giữ nguyên các file khác. */
export async function expandZips(srcs: Src[]): Promise<Src[]> {
  const out: Src[] = [];
  for (const s of srcs) {
    if (extOf(s.name) !== '.zip') {
      out.push(s);
      continue;
    }
    let files: Record<string, Uint8Array>;
    try {
      files = unzipSync(await s.bytes());
    } catch {
      throw new Error(`Không giải nén được ${baseName(s.name)}.`);
    }
    for (const [name, data] of Object.entries(files)) if (!name.endsWith('/') && !name.startsWith('__MACOSX/')) out.push(memSrc(name, data));
  }
  return out;
}
