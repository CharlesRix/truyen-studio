// Tách lời thoại / lời kể trong một đoạn văn.

export interface Span {
  /** Vị trí nội dung bên trong ngoặc (không gồm dấu ngoặc). */
  s: number;
  e: number;
}

const OPEN: Record<string, string> = { '“': '”', '「': '」', '『': '』' };

/** Các lời thoại trong đoạn (ngoặc kép cong, 「」『』 hoặc ngoặc kép thẳng). */
export function quoteSpans(text: string): Span[] {
  const spans: Span[] = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    const close = OPEN[ch];
    if (close) {
      let j = text.indexOf(close, i + 1);
      // Ngoặc mở tiếp theo xuất hiện trước ngoặc đóng → coi như thiếu ngoặc đóng.
      if (j < 0) j = n;
      spans.push({ s: i + 1, e: j });
      i = j + 1;
    } else if (ch === '"' || ch === '＂') {
      let j = i + 1;
      while (j < n && text[j] !== '"' && text[j] !== '＂') j++;
      spans.push({ s: i + 1, e: j });
      i = j + 1;
    } else i++;
  }
  return spans;
}

/** Phần lời kể (bù của các lời thoại, tính cả dấu ngoặc). */
export function narrationSpans(text: string, quotes = quoteSpans(text)): Span[] {
  const out: Span[] = [];
  let pos = 0;
  for (const q of quotes) {
    const qs = Math.max(0, q.s - 1);
    if (qs > pos) out.push({ s: pos, e: qs });
    pos = Math.min(text.length, q.e + 1);
  }
  if (pos < text.length) out.push({ s: pos, e: text.length });
  return out;
}

export function inSpans(spans: Span[], pos: number): boolean {
  for (const sp of spans) if (pos >= sp.s && pos < sp.e) return true;
  return false;
}
