// Bộ từ điển kiểu Quick Translator: Names, VietPhrase, Pronouns, phiên âm, luật nhân.
import type { Lang } from '../lang/lang';
import { compileRules, type Rule, type RuleIndex, indexRules } from '../engine/rules';

export interface DictLayer {
  name: string;
  map: Map<string, string>;
  /** Độ dài khoá dài nhất theo mã ký tự đầu tiên. */
  maxByFirst: Map<number, number>;
}

/** Đọc file `khoá=giá trị` kiểu QT. Mục xuất hiện trước được giữ. */
export function parseDict(text: string): Map<string, string> {
  const map = new Map<string, string>();
  let start = 0;
  if (text.charCodeAt(0) === 0xfeff) start = 1;
  const n = text.length;
  while (start < n) {
    let end = text.indexOf('\n', start);
    if (end < 0) end = n;
    let line = text.slice(start, end);
    start = end + 1;
    if (line.endsWith('\r')) line = line.slice(0, -1);
    if (!line || line[0] === '#' || line.startsWith('//')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    if (!key || map.has(key)) continue;
    map.set(key, line.slice(eq + 1).trim());
  }
  return map;
}

export function serializeDict(map: Map<string, string>): string {
  const lines: string[] = [];
  for (const [k, v] of map) lines.push(`${k}=${v}`);
  return lines.join('\n') + (lines.length ? '\n' : '');
}

export function buildLayer(name: string, map: Map<string, string>): DictLayer {
  const maxByFirst = new Map<number, number>();
  for (const key of map.keys()) {
    const c = key.charCodeAt(0);
    const cur = maxByFirst.get(c);
    if (cur === undefined || key.length > cur) maxByFirst.set(c, key.length);
  }
  return { name, map, maxByFirst };
}

export function layerSet(layer: DictLayer, key: string, value: string) {
  layer.map.set(key, value);
  const c = key.charCodeAt(0);
  const cur = layer.maxByFirst.get(c);
  if (cur === undefined || key.length > cur) layer.maxByFirst.set(c, key.length);
}

/** Độ dài khoá dài nhất bắt đầu tại i (0 nếu không có). */
export function longest(layer: DictLayer, text: string, i: number, cap = 64): number {
  const max = layer.maxByFirst.get(text.charCodeAt(i));
  if (!max) return 0;
  let len = Math.min(max, text.length - i, cap);
  for (; len > 0; len--) if (layer.map.has(text.substr(i, len))) return len;
  return 0;
}

/** Mọi độ dài khớp tại i, từ dài tới ngắn. */
export function allMatches(layer: DictLayer, text: string, i: number, min = 1, cap = 64): number[] {
  const max = layer.maxByFirst.get(text.charCodeAt(i));
  if (!max) return [];
  const out: number[] = [];
  for (let len = Math.min(max, text.length - i, cap); len >= min; len--)
    if (layer.map.has(text.substr(i, len))) out.push(len);
  return out;
}

export function firstMeaning(value: string): string {
  const i = value.indexOf('/');
  return (i < 0 ? value : value.slice(0, i)).trim();
}

export function meanings(value: string): string[] {
  if (!value.includes('/')) return [value.trim()];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of value.split('/')) {
    const t = part.trim();
    if (!seen.has(t)) {
      seen.add(t);
      out.push(t);
    }
  }
  return out.length ? out : [''];
}

export interface ExtraDict {
  name: string;
  map: Map<string, string>;
}

export class DictSet {
  /** Ngôn ngữ nguồn mà bộ này phục vụ. */
  lang: Lang = 'zh';
  /** Names riêng của truyện — luôn được ưu tiên. */
  projNames: DictLayer = buildLayer('Names (truyện)', new Map());
  /** VietPhrase riêng của truyện. */
  projVp: DictLayer = buildLayer('VietPhrase (truyện)', new Map());
  names: DictLayer = buildLayer('Names', new Map());
  vp: DictLayer = buildLayer('VietPhrase', new Map());
  pronouns: DictLayer = buildLayer('Pronouns', new Map());
  hv: Map<string, string> = new Map();
  rules: Rule[] = [];
  ruleIndex: RuleIndex = indexRules([]);
  /** Từ điển tra nghĩa (LacViet, ThieuChuu, CEDICT...) — không tham gia dịch. */
  extras: ExtraDict[] = [];

  setRules(text: string) {
    this.rules = compileRules(text);
    this.ruleIndex = indexRules(this.rules);
  }

  hanviet(ch: string): string {
    return this.hv.get(ch) ?? '';
  }

  /** Phiên âm Hán Việt cho cả cụm. */
  hanvietOf(text: string): string {
    const parts: string[] = [];
    for (const ch of text) {
      const h = this.hv.get(ch);
      parts.push(h ? firstMeaning(h) : ch);
    }
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  }

  stats() {
    return {
      names: this.names.map.size,
      vp: this.vp.map.size,
      pronouns: this.pronouns.map.size,
      hv: this.hv.size,
      rules: this.rules.length,
      projNames: this.projNames.map.size,
      projVp: this.projVp.map.size,
      extras: this.extras.map((e) => ({ name: e.name, size: e.map.size })),
    };
  }
}

/** CC-CEDICT: `繁 简 [pin1 yin1] /nghĩa 1/nghĩa 2/` → khoá cả giản lẫn phồn thể. */
export function parseCedict(text: string): Map<string, string> {
  const map = new Map<string, string>();
  const re = /^(\S+) (\S+) \[([^\]]*)\] \/(.*)\/\s*$/;
  for (const line of text.split('\n')) {
    if (!line || line[0] === '#') continue;
    const m = re.exec(line.endsWith('\r') ? line.slice(0, -1) : line);
    if (!m) continue;
    const val = `[${m[3]}] ${m[4].split('/').join('; ')}`;
    for (const key of m[1] === m[2] ? [m[2]] : [m[2], m[1]]) {
      const prev = map.get(key);
      map.set(key, prev ? prev + ' ‖ ' + val : val);
    }
  }
  return map;
}
