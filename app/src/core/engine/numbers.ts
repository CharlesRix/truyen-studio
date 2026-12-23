// Số Hán / Ả Rập.

const DIG: Record<string, number> = {
  零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
};
const UNIT: Record<string, number> = { 十: 10, 百: 100, 千: 1000 };
const BIG: Record<string, number> = { 万: 1e4, 萬: 1e4, 亿: 1e8, 億: 1e8 };

export function isNumChar(ch: string): boolean {
  return (
    (ch >= '0' && ch <= '9') || (ch >= '０' && ch <= '９') || ch in DIG || ch in UNIT || ch in BIG
  );
}

/** Ký tự chỉ là chữ số (không gồm 十百千万亿) — dùng cho token <y>. */
export function isDigitChar(ch: string): boolean {
  return (ch >= '0' && ch <= '9') || (ch >= '０' && ch <= '９') || ch in DIG;
}

function arabic(ch: string): number {
  if (ch >= '0' && ch <= '9') return ch.charCodeAt(0) - 48;
  if (ch >= '０' && ch <= '９') return ch.charCodeAt(0) - 0xff10;
  return -1;
}

/** Đọc từng chữ số: 二〇二四 → "2024". */
export function parseDigits(s: string): string | null {
  let out = '';
  for (const ch of s) {
    const a = arabic(ch);
    if (a >= 0) out += a;
    else if (ch in DIG) out += DIG[ch];
    else return null;
  }
  return out || null;
}

/** 三万五千 → 35000, 二十 → 20, 3万 → 30000. */
export function parseChineseNumber(s: string): number | null {
  if (!s) return null;
  let hasUnit = false;
  for (const ch of s) if (ch in UNIT || ch in BIG) hasUnit = true;
  if (!hasUnit) {
    const d = parseDigits(s);
    return d === null ? null : Number(d);
  }
  let total = 0;
  let section = 0;
  let num = 0;
  let hasNum = false;
  let prevArabic = false;
  for (const ch of s) {
    const a = arabic(ch);
    if (a >= 0) {
      num = prevArabic ? num * 10 + a : a;
      hasNum = true;
      prevArabic = true;
      continue;
    }
    prevArabic = false;
    if (ch in DIG) {
      num = DIG[ch];
      hasNum = true;
    } else if (ch in UNIT) {
      section += (hasNum ? num : 1) * UNIT[ch];
      num = 0;
      hasNum = false;
    } else if (ch in BIG) {
      section += hasNum ? num : 0;
      total += (section || 1) * BIG[ch];
      section = 0;
      num = 0;
      hasNum = false;
    } else return null;
  }
  return total + section + (hasNum ? num : 0);
}
