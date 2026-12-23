// Ngôn ngữ nguồn của truyện: nhận diện, tên gọi, nhãn các lớp.
import { countHan, hasHan } from '../text';
import type { LayerDef } from '../types';

export type Lang = 'zh' | 'en' | 'ko';
export const LANGS: Lang[] = ['zh', 'en', 'ko'];

export interface LangInfo {
  /** Tên trong giao diện: "tiếng Trung". */
  name: string;
  /** Nhãn ngắn của từng loại lớp trong thẻ Dòng dịch. */
  tag: Partial<Record<LayerDef['kind'], string>>;
  /** Tên mặc định của các lớp tính tự động. */
  layer: Partial<Record<LayerDef['kind'], string>>;
  /** Cách gọi cụm gốc trong ô nhập. */
  term: string;
  /** Tên từ điển dịch cụm. */
  dict: string;
}

export const LANG_INFO: Record<Lang, LangInfo> = {
  zh: {
    name: 'tiếng Trung',
    tag: { raw: 'Trung', hv: 'Hán Việt', vp: 'VietPhrase', vpall: 'Đủ nghĩa' },
    layer: { raw: 'Trung', hv: 'Hán Việt', vp: 'VietPhrase một nghĩa', vpall: 'VietPhrase' },
    term: 'chữ Hán',
    dict: 'VietPhrase',
  },
  en: {
    name: 'tiếng Anh',
    tag: { raw: 'Anh', vp: 'Theo từ điển', vpall: 'Đủ nghĩa' },
    layer: { raw: 'Anh', vp: 'Theo từ điển, một nghĩa', vpall: 'Theo từ điển, đủ nghĩa' },
    term: 'từ hoặc cụm tiếng Anh',
    dict: 'Từ điển Anh–Việt',
  },
  ko: {
    name: 'tiếng Hàn',
    tag: { raw: 'Hàn', hv: 'Hán Việt / phiên âm', vp: 'Theo từ điển', vpall: 'Đủ nghĩa' },
    layer: { raw: 'Hàn', hv: 'Hán Việt / phiên âm', vp: 'Theo từ điển, một nghĩa', vpall: 'Theo từ điển, đủ nghĩa' },
    term: 'từ hoặc cụm tiếng Hàn',
    dict: 'Từ điển Hàn–Việt',
  },
};

const HANGUL = /[가-힣ㄱ-ㆎᄀ-ᇿ]/;
const HANGUL_G = /[가-힣ㄱ-ㆎᄀ-ᇿ]/g;
export const hasHangul = (s: string): boolean => HANGUL.test(s);
export const countHangul = (s: string): number => s.match(HANGUL_G)?.length ?? 0;
/** Có chữ Hán hoặc Hangul: chắc chắn không phải tiếng Việt. */
export const hasForeign = (s: string): boolean => hasHan(s) || hasHangul(s);

const VIET = /[ăâđêôơưĂÂĐÊÔƠƯ\u1ea0-\u1ef9]/g;
const EN_STOP = /\b(?:the|and|of|to|was|were|in|that|it|his|her|he|she|you|with|for|had|not|but|as|at|on|is|this|from|have|my)\b/gi;

/** Đoán ngôn ngữ nguồn từ một mẫu văn bản; null = không đủ căn cứ hoặc là tiếng Việt. */
export function detectLang(text: string): Lang | null {
  const s = text.slice(0, 40_000);
  const ko = countHangul(s);
  const han = countHan(s);
  if (ko + han >= 2) {
    const latin = s.match(/[A-Za-z]/g)?.length ?? 0;
    if ((ko + han) * 4 > latin) return ko >= han * 0.3 ? 'ko' : 'zh';
  }
  const words = s.match(/[A-Za-z']+/g)?.length ?? 0;
  if (!words || (s.match(VIET)?.length ?? 0) > words * 0.05) return null;
  const stop = s.match(EN_STOP)?.length ?? 0;
  if (words < 8) return stop > 0 || !/[^\x00-\u024f\u2010-\u2026]/.test(s) ? 'en' : null;
  return stop > words * 0.08 ? 'en' : null;
}

/** Ngôn ngữ của một đoạn raw ngắn: chỉ nhìn hệ chữ. */
export function scriptOf(raw: string): Lang {
  return hasHangul(raw) ? 'ko' : hasHan(raw) ? 'zh' : 'en';
}

/** Đổi nhãn các lớp tính tự động theo ngôn ngữ; tên người dùng tự đặt được giữ nguyên. */
export function layersFor(lang: Lang, layers: LayerDef[]): LayerDef[] {
  const info = LANG_INFO[lang].layer;
  const isDefault = (l: LayerDef) => LANGS.some((x) => LANG_INFO[x].layer[l.kind] === l.name);
  const out = layers.filter((l) => l.kind !== 'hv' || info.hv).map((l) => (l.kind !== 'text' && info[l.kind] && isDefault(l) ? { ...l, name: info[l.kind]! } : l));
  if (info.hv && !out.some((l) => l.kind === 'hv')) out.splice(Math.max(0, out.findIndex((l) => l.kind === 'raw')) + 1, 0, { id: 'hv', name: info.hv, kind: 'hv' });
  return out;
}

const THIRD: Record<Lang, RegExp> = {
  zh: /[他她]/g,
  en: /\b(?:he|she|him|her)\b/gi,
  ko: /그녀|그(?=[는가를의도와만]?(?:\s|$)|에게|한테)/g,
};
/** Vị trí các đại từ ngôi ba trong [from, to) của đoạn raw. */
export function thirdPersons(raw: string, from = 0, to = raw.length): Array<{ s: number; e: number }> {
  const re = new RegExp(THIRD[scriptOf(raw)].source, THIRD[scriptOf(raw)].flags);
  const out: Array<{ s: number; e: number }> = [];
  re.lastIndex = from;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) && m.index < to) out.push({ s: m.index, e: m.index + m[0].length });
  return out;
}

const SECOND: Record<Lang, RegExp> = {
  zh: /[你您](?!们|們)/,
  en: /\b(?:you|your|yours|yourself)\b/i,
  ko: /(?:^|[\s"“‘(])(?:너|네|넌|널|니가|당신|그대|자네|선배|형|오빠|누나|언니)/,
};
export const hasSecondPerson = (raw: string): boolean => SECOND[scriptOf(raw)].test(raw);

/** Tên/cụm gốc có xuất hiện trong raw không: chữ Latin phải trọn từ, chữ Hán và Hangul thì chỉ cần chứa. */
export function rawIncludes(raw: string, term: string): boolean {
  let i = raw.indexOf(term);
  if (i < 0 || hasForeign(term)) return i >= 0;
  while (i >= 0) {
    if (!/[\p{L}\p{N}]/u.test(raw[i - 1] ?? '') && !/[\p{L}\p{N}]/u.test(raw[i + term.length] ?? '')) return true;
    i = raw.indexOf(term, i + 1);
  }
  return false;
}
