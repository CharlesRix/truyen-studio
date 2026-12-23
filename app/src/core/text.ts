// Tiện ích văn bản dùng chung (không phụ thuộc Node hay trình duyệt).

export function isHanCode(cp: number): boolean {
  return (
    (cp >= 0x4e00 && cp <= 0x9fff) ||
    (cp >= 0x3400 && cp <= 0x4dbf) ||
    (cp >= 0xf900 && cp <= 0xfaff) ||
    (cp >= 0x20000 && cp <= 0x323af)
  );
}

export function isHanAt(text: string, i: number): boolean {
  const cp = text.codePointAt(i);
  return cp !== undefined && isHanCode(cp);
}

/** Độ dài (đơn vị UTF-16) của ký tự tại vị trí i. */
export function charLen(text: string, i: number): number {
  const c = text.charCodeAt(i);
  return c >= 0xd800 && c <= 0xdbff && i + 1 < text.length ? 2 : 1;
}

const HAN_GLOBAL = /[㐀-䶿一-鿿豈-﫿]/g;
export function countHan(text: string): number {
  const m = text.match(HAN_GLOBAL);
  return m ? m.length : 0;
}
export function hasHan(text: string): boolean {
  return /[㐀-䶿一-鿿豈-﫿]/.test(text);
}

/** Tách văn bản thành các đoạn không rỗng (bỏ thụt đầu dòng toàn giác). */
export function splitParagraphs(text: string): string[] {
  const out: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    const t = line.replace(/^[\s　﻿]+|[\s　]+$/g, '');
    if (t) out.push(t);
  }
  return out;
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const WB = '\\p{L}\\p{M}\\p{N}';
/** Regex khớp nguyên từ tiếng Việt (ranh giới theo chữ cái Unicode). */
export function wordRegex(words: string | string[], flags = 'giu'): RegExp {
  const list = (Array.isArray(words) ? words : [words])
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map(escapeRegExp);
  return new RegExp(`(?<![${WB}])(?:${list.join('|')})(?![${WB}])`, flags);
}

export function capitalize(s: string): string {
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (/\p{L}/u.test(ch)) return s.slice(0, i) + ch.toLocaleUpperCase('vi') + s.slice(i + 1);
    if (/\p{N}/u.test(ch)) return s;
  }
  return s;
}

/** Giữ kiểu hoa/thường của từ gốc khi thay bằng từ mới. */
export function matchCase(src: string, repl: string): string {
  if (!src || !repl) return repl;
  const letters = src.replace(/[^\p{L}]/gu, '');
  if (letters.length > 1 && letters === letters.toLocaleUpperCase('vi') && letters !== letters.toLocaleLowerCase('vi'))
    return repl.toLocaleUpperCase('vi');
  const first = letters[0];
  if (first && first === first.toLocaleUpperCase('vi') && first !== first.toLocaleLowerCase('vi')) return capitalize(repl);
  return repl;
}

export function stripDiacritics(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFC');
}

export function nfc(s: string): string {
  return s.normalize('NFC');
}

export function pad(n: number, width = 4): string {
  return String(n).padStart(width, '0');
}
