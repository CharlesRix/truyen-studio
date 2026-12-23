// Soát lỗi bản dịch so với raw. Trả về danh sách vấn đề và các đề xuất sửa tự động.
import { quoteSpans } from '../dialogue/quotes';
import { layerGroups } from '../project/groups';
import { countHangul, hasForeign, rawIncludes, scriptOf, type Lang } from '../lang/lang';
import { countHan, escapeRegExp, matchCase, stripDiacritics } from '../text';
import type { Chapter, Edit, Issue, Proposal } from '../types';

export interface LintOptions {
  /** Tên riêng của truyện: [tên trong raw, tên Việt chuẩn, các cách gọi khác được chấp nhận]. */
  names: Array<[string, string, string[]?]>;
  quoteStyle: 'straight' | 'curly';
  ellipsis: '...' | '…';
  /** Bật/tắt nhóm kiểm tra. */
  checks?: Partial<Record<LintCheck, boolean>>;
}

export type LintCheck =
  | 'untranslated' | 'empty' | 'quotes' | 'length' | 'name_missing' | 'name_variant' | 'number' | 'code' | 'marker' | 'style';

export const LINT_LABELS: Record<LintCheck, string> = {
  untranslated: 'Sót chữ gốc',
  empty: 'Đoạn chưa dịch',
  quotes: 'Lệch số lời thoại',
  length: 'Độ dài bất thường',
  name_missing: 'Thiếu tên riêng',
  name_variant: 'Tên viết sai/mất dấu',
  number: 'Lệch số liệu',
  code: 'Lọt mã / ký tự lạ',
  marker: 'Đánh dấu cần soát',
  style: 'Dấu câu, khoảng trắng',
};

/** Từ tiếng Anh thường gặp mà không trùng với âm tiết tiếng Việt viết không dấu. */
const EN_WORDS = /\b(?:the|and|of|was|were|his|her|they|with|that|have|had|you|this|from|she|would|could|your|there|been|which|when|what|said)\b/gi;
/** Một cụm từ bốn từ tiếng Anh trở lên còn sót trong bản dịch. */
function englishRun(text: string): string | null {
  for (const m of text.matchAll(/[A-Za-z'’]+(?:[ ,;]+[A-Za-z'’]+){3,}/g)) if ((m[0].match(EN_WORDS)?.length ?? 0) >= 2) return m[0];
  return null;
}

/** Độ dài bản Việt so với raw: [đơn vị đếm, tối thiểu để xét, tỉ lệ ngắn, tỉ lệ dài, tên đơn vị]. */
const LENGTH: Record<Lang, [(s: string) => number, number, number, number, string]> = {
  zh: [countHan, 12, 1.8, 10, 'chữ Hán'],
  ko: [countHangul, 15, 1, 7, 'âm tiết Hàn'],
  en: [(s) => s.length, 60, 0.45, 2.6, 'ký tự tiếng Anh'],
};

export function lintChapter(ch: Chapter, layer: string, opt: LintOptions): { issues: Issue[]; fixes: Proposal[] } {
  const issues: Issue[] = [];
  const fixes: Proposal[] = [];
  const on = (c: LintCheck) => opt.checks?.[c] !== false;
  const groups = layerGroups(ch, layer);
  if (!groups.some((g) => g.text)) return { issues, fixes };
  let seq = 0;
  const add = (seg: number, type: LintCheck, severity: Issue['severity'], explanation: string, extra: Partial<Issue> = {}) =>
    issues.push({ id: `L${ch.id}-${seg}-${type}-${seq++}`, chapter: ch.id, seg, layer, type, severity, explanation, source: 'lint', status: 'open', ...extra });

  const isNameCase = (got: string) => got.split(/\s+/).every((w) => /^\p{Lu}/u.test(w));
  const variantRes = opt.names
    .filter(([, vi]) => vi && vi.includes(' ') && isNameCase(vi))
    .map(([zh, vi]) => ({
      zh,
      vi,
      loose: new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(stripDiacritics(vi))}(?![\\p{L}\\p{N}])`, 'giu'),
      // Mất chữ cái đầu (thường do lỗi mã hoá Â, Đ, Ô...).
      cut: new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(vi.slice(1))}(?![\\p{L}\\p{N}])`, 'gu'),
    }));

  for (const g of groups) {
    const text = g.text.normalize('NFC');
    const raw = g.raw;
    if (!text) {
      if (on('empty') && raw.trim()) add(g.i, 'empty', 'high', 'Đoạn raw chưa có bản dịch ở lớp này.', { raw_quote: raw.slice(0, 80) });
      continue;
    }
    const lang = scriptOf(raw);
    if (on('untranslated')) {
      const left = hasForeign(text) ? (text.match(/[㐀-䶿一-鿿]+|[가-힣]+/g) ?? []) : lang === 'en' ? [englishRun(text) ?? ''].filter(Boolean) : [];
      if (left.length) add(g.i, 'untranslated', 'high', `Còn ${lang === 'en' && !hasForeign(text) ? 'câu tiếng Anh' : lang === 'ko' ? 'chữ Hàn' : 'chữ Hán'} trong bản dịch: ${left.slice(0, 5).join(' ').slice(0, 80)}`, { vi_quote: left[0] });
    }
    const rq = quoteSpans(raw).length;
    const vq = quoteSpans(text).length;
    if (on('quotes') && rq !== vq)
      add(g.i, 'quotes', 'low', `Raw có ${rq} lời thoại, bản dịch có ${vq}.`);
    const [count, minLen, short, long, unit] = LENGTH[lang];
    const zh = count(raw);
    if (on('length') && zh >= minLen) {
      const r = text.length / zh;
      if (r < short) add(g.i, 'length', 'medium', `Bản dịch ngắn bất thường (${text.length} ký tự cho ${zh} ${unit}) — nghi sót ý.`);
      else if (r > long) add(g.i, 'length', 'low', `Bản dịch dài bất thường (${text.length} ký tự cho ${zh} ${unit}) — nghi thêm ý hoặc lệch đoạn.`);
    }
    if (on('name_missing')) {
      const lower = text.toLowerCase();
      for (const [z, vi, alts] of opt.names) {
        if (z.length < 2 || !vi || !rawIncludes(raw, z)) continue;
        if (lower.includes(vi.toLowerCase())) continue;
        if (alts?.some((a) => a && lower.includes(a.toLowerCase()))) continue;
        add(g.i, 'name_missing', 'low', `Raw có 「${z}」 nhưng bản dịch không có "${vi}".`, { raw_quote: z });
      }
    }
    if (on('name_variant')) {
      const loose = stripDiacritics(text);
      const edits: Edit[] = [];
      for (const v of variantRes) {
        if (!rawIncludes(raw, v.zh)) continue;
        v.loose.lastIndex = 0;
        let m: RegExpExecArray | null;
        if (loose.length === text.length)
          while ((m = v.loose.exec(loose))) {
            const got = text.substr(m.index, m[0].length);
            if (got.toLowerCase() !== v.vi.toLowerCase() && isNameCase(got)) {
              add(g.i, 'name_variant', 'medium', `"${got}" khác tên chuẩn "${v.vi}".`, { vi_quote: got, suggestion: v.vi });
              edits.push({ s: m.index, e: m.index + got.length, o: got, n: v.vi });
            }
          }
        v.cut.lastIndex = 0;
        while ((m = v.cut.exec(text))) {
          const before = text[m.index - 1] ?? '';
          if (before.toLowerCase() === v.vi[0].toLowerCase()) continue;
          if (edits.some((e) => m!.index >= e.s && m!.index < e.e)) continue;
          add(g.i, 'name_variant', 'medium', `"${m[0]}" có vẻ mất chữ đầu của "${v.vi}".`, { vi_quote: m[0], suggestion: v.vi });
          edits.push({ s: m.index, e: m.index + m[0].length, o: m[0], n: v.vi });
        }
      }
      if (edits.length && text === g.text) {
        edits.sort((a, b) => a.s - b.s);
        const clean = edits.filter((e, k) => k === 0 || e.s >= edits[k - 1].e);
        fixes.push({ id: `${ch.id}-${g.i}-fixname`, ch: ch.id, seg: g.i, layer, kind: 'fix', rule: 'Sửa tên riêng', conf: 2, edits: clean, before: g.text, key: 'f:name' });
      }
    }
    if (on('number')) {
      if (/[一二三四五六七八九十百千几数两兩\d][万萬]/.test(raw) && !/vạn|muôn|nghìn|ngàn|\d{5,}|triệu/i.test(text))
        add(g.i, 'number', 'low', 'Raw có 万 (vạn) nhưng bản dịch không có vạn/nghìn tương ứng.');
      const digits = raw.match(/\d+/g);
      if (digits) for (const dg of digits) if (!text.includes(dg) && dg.length >= 2) add(g.i, 'number', 'low', `Raw có số ${dg} không thấy trong bản dịch.`);
    }
    if (on('code') && /```|\bimport [a-z_]+|\bdef \w+\(|<\/?[a-z][a-z0-9]*>|\\n|�/.test(text))
      add(g.i, 'code', 'high', 'Bản dịch có dấu hiệu lọt mã, thẻ hoặc ký tự lỗi mã hoá.');
    if (on('marker')) {
      const m = text.match(/〔CẦN SOÁT:[^〕]*〕/g);
      if (m) for (const mk of m) add(g.i, 'marker', 'medium', mk, { vi_quote: mk });
    }
    if (on('style')) {
      const edits: Edit[] = [];
      const push = (re: RegExp, fn: (m: RegExpExecArray) => string | null) => {
        re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(g.text))) {
          const n = fn(m);
          if (n !== null && n !== m[0]) edits.push({ s: m.index, e: m.index + m[0].length, o: m[0], n });
          if (!m[0]) re.lastIndex++;
        }
      };
      if (opt.quoteStyle === 'straight') push(/[“”]/g, () => '"');
      if (opt.ellipsis === '...') push(/…+/g, () => '...');
      else push(/\.{3,}/g, () => '…');
      push(/ {2,}/g, () => ' ');
      push(/ +([,;:!?])/g, (m) => m[1]);
      push(/ +\.(?!\.)/g, () => '.');
      push(/^ +| +$/g, () => '');
      if (edits.length) {
        edits.sort((a, b) => a.s - b.s);
        const clean = edits.filter((e, k) => k === 0 || e.s >= edits[k - 1].e);
        add(g.i, 'style', 'low', `${clean.length} chỗ dấu câu/khoảng trắng chưa theo quy ước.`);
        fixes.push({ id: `${ch.id}-${g.i}-fixstyle`, ch: ch.id, seg: g.i, layer, kind: 'fix', rule: 'Chuẩn hoá dấu câu', conf: 3, edits: clean, before: g.text, key: 'f:style' });
      }
    }
  }
  return { issues, fixes };
}

/** Gợi ý tên riêng chưa có trong từ điển: các cụm 2–4 chữ Hán lặp lại nhiều và hay đứng trước động từ nói. */
export function nameCandidates(paras: string[], known: (s: string) => boolean, minCount = 6): Array<{ zh: string; count: number }> {
  const counts = new Map<string, number>();
  const re = /([一-鿿]{2,4})(?=(?:冷冷|淡淡|笑着|轻声|低声)?(?:道|说|問|问|笑道|喝道|想|心想|点头|摇头|皱眉|看向|望向)[：:，,。“])/g;
  for (const p of paras) {
    let m: RegExpExecArray | null;
    re.lastIndex = 0;
    while ((m = re.exec(p))) {
      const full = m[1];
      for (let len = 2; len <= full.length; len++) {
        const s = full.slice(full.length - len);
        counts.set(s, (counts.get(s) ?? 0) + 1);
      }
    }
  }
  return [...counts.entries()]
    .filter(([z, c]) => c >= minCount && !known(z) && !/^[他她我你它这那的了是在有不也就都而和与]/.test(z) && !/[的了着过地得]$/.test(z))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 80)
    .map(([zh, count]) => ({ zh, count }));
}

export { matchCase };
