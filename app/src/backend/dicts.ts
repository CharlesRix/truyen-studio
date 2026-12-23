// Dựng DictSet từ các file từ điển kiểu QT (đã ở dạng văn bản).
import { buildLayer, DictSet, parseCedict, parseDict } from '../core/dict/dictset';
import { LANGS, type Lang } from '../core/lang/lang';
import type { DictFile } from './vault';

export type DictRole = 'vp' | 'names' | 'hv' | 'pronouns' | 'rules' | 'cedict' | 'extra' | 'en' | 'ko';

/** Vai trò của file theo tên (không phân biệt hoa thường). */
export function roleOf(name: string): DictRole | null {
  const n = name.toLowerCase();
  if (!n.endsWith('.txt')) return null;
  if (/^vietphrase.*\.txt$/.test(n)) return 'vp';
  if (/^names?\d*\.txt$/.test(n)) return 'names';
  if (n === 'chinesephienamwords.txt' || n === 'phienam.txt' || n === 'hanviet.txt') return 'hv';
  if (/^(?:enviet|anhviet).*\.txt$/.test(n)) return 'en';
  if (/^(?:koviet|hanquocviet).*\.txt$/.test(n)) return 'ko';
  if (n === 'pronouns.txt') return 'pronouns';
  if (n === 'rule.txt' || n === 'rules.txt' || n === 'luatnhan.txt') return 'rules';
  if (n.startsWith('cedict')) return 'cedict';
  if (/^(lacviet|thieuchuu|babylon|nghia|hanviettudien).*\.txt$/.test(n)) return 'extra';
  return null;
}

export const ROLE_LABEL: Record<DictRole, string> = {
  vp: 'VietPhrase',
  names: 'Names',
  hv: 'Phiên âm Hán Việt',
  pronouns: 'Pronouns',
  rules: 'Luật nhân',
  cedict: 'CC-CEDICT (tra nghĩa)',
  extra: 'Từ điển tra nghĩa',
  en: 'Từ điển Anh–Việt',
  ko: 'Từ điển Hàn–Việt',
};

/** Các loại file mỗi ngôn ngữ cần; phiên âm Hán Việt dùng chung cho từ gốc Hán trong tiếng Hàn. */
const LANG_ROLES: Record<Lang, DictRole[]> = {
  zh: ['vp', 'names', 'hv', 'pronouns', 'rules', 'cedict', 'extra'],
  en: ['en'],
  ko: ['ko', 'hv'],
};
export const usedBy = (name: string, lang: Lang): boolean => {
  const role = roleOf(name);
  return !!role && LANG_ROLES[lang].includes(role);
};
export const langsOf = (name: string): Lang[] => LANGS.filter((l) => usedBy(name, l));

/** File đứng trước được ưu tiên: mục trùng khoá ở file sau bị bỏ qua. */
export function buildDictSet(files: DictFile[], lang: Lang = 'zh'): DictSet {
  const d = new DictSet();
  d.lang = lang;
  const names = new Map<string, string>();
  const vp = new Map<string, string>();
  let rules = '';
  let pronouns: Map<string, string> | null = null;
  for (const f of files) {
    const role = roleOf(f.name);
    if (!role || !LANG_ROLES[lang].includes(role)) continue;
    if (role === 'vp' || role === 'en' || role === 'ko') for (const [k, v] of parseDict(f.text)) if (!vp.has(k)) vp.set(k, v);
    if (role === 'names') for (const [k, v] of parseDict(f.text)) if (!names.has(k)) names.set(k, v);
    if (role === 'hv') for (const [k, v] of parseDict(f.text)) if (!d.hv.has(k)) d.hv.set(k, v);
    if (role === 'pronouns') {
      pronouns ??= new Map();
      for (const [k, v] of parseDict(f.text)) if (!pronouns.has(k)) pronouns.set(k, v);
    }
    if (role === 'rules') rules += f.text + '\n';
    if (role === 'cedict') d.extras.push({ name: 'CC-CEDICT', map: parseCedict(f.text) });
    if (role === 'extra') d.extras.push({ name: f.name.replace(/\.txt$/i, ''), map: parseDict(f.text) });
  }
  d.names = buildLayer('Names', names);
  d.vp = buildLayer(lang === 'zh' ? 'VietPhrase' : ROLE_LABEL[lang], vp);
  if (pronouns) d.pronouns = buildLayer('Pronouns', pronouns);
  if (rules) d.setRules(rules);
  return d;
}
