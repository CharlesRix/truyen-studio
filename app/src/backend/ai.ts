// AI phụ trợ qua endpoint tương thích OpenAI (CLIProxyAPI, codex-lb, hoặc API chính thức).
import { CharIndex } from '../core/dialogue/attribute';
import { narrationSpans, quoteSpans } from '../core/dialogue/quotes';
import { LANG_INFO, thirdPersons, type Lang } from '../core/lang/lang';
import type { AiSettings, Chapter, Character, GlossaryEntry, QuoteAttr } from '../core/types';

export const AI_PRESETS = [
  { name: 'CLIProxyAPI', baseUrl: 'http://127.0.0.1:8317/v1' },
  { name: 'codex-lb', baseUrl: 'http://127.0.0.1:2455/v1' },
  { name: 'OpenAI', baseUrl: 'https://api.openai.com/v1' },
];

function base(s: AiSettings): string {
  return s.baseUrl.replace(/\/+$/, '');
}
function headers(s: AiSettings): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (s.apiKey) h.Authorization = 'Bearer ' + s.apiKey;
  return h;
}

export async function listModels(s: AiSettings): Promise<string[]> {
  const res = await fetch(base(s) + '/models', { headers: headers(s), signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const json = (await res.json()) as any;
  const list = Array.isArray(json?.data) ? json.data : Array.isArray(json) ? json : [];
  return list.map((m: any) => String(m.id ?? m.name ?? m)).filter(Boolean).sort();
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export async function chat(s: AiSettings, messages: ChatMessage[], model = s.model, timeoutMs = 180000): Promise<string> {
  if (!s.baseUrl) throw new Error('Chưa cấu hình địa chỉ AI (Cài đặt → AI).');
  if (!model) throw new Error('Chưa chọn model AI.');
  const body: Record<string, unknown> = { model, messages, stream: false };
  if (Number.isFinite(s.temperature)) body.temperature = s.temperature;
  const res = await fetch(base(s) + '/chat/completions', {
    method: 'POST',
    headers: headers(s),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`AI trả lỗi HTTP ${res.status}: ${text.slice(0, 400)}`);
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('AI trả về dữ liệu không phải JSON: ' + text.slice(0, 200));
  }
  const content = json?.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((c: any) => c?.text ?? '').join('');
  throw new Error('AI không trả nội dung: ' + text.slice(0, 200));
}

/** Lấy khối JSON đầu tiên trong câu trả lời (bỏ rào ```json). */
export function extractJson<T = unknown>(text: string): T {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const body = (fenced ? fenced[1] : text).trim();
  const start = body.search(/[[{]/);
  if (start < 0) throw new Error('Không tìm thấy JSON trong câu trả lời của AI.');
  const open = body[start];
  const close = open === '{' ? '}' : ']';
  const end = body.lastIndexOf(close);
  return JSON.parse(body.slice(start, end + 1)) as T;
}

const STYLE_ZH = `Nguyên tắc dịch Trung → Việt cho tiểu thuyết:
- Tên riêng dùng âm Hán Việt đã chốt trong bảng tên; không tự đổi.
- Xưng hô phụ thuộc quan hệ có hướng (A nói với B khác B nói với A), không suy từ 我/你.
- Thành ngữ, điển cố: ưu tiên diễn đạt tự nhiên; chỉ giữ âm Hán Việt khi cần màu sắc cổ phong và người đọc vẫn hiểu.
- Không bịa điển tích; nếu không chắc, nói rõ là chưa chắc.`;

const STYLE_EN = `Nguyên tắc dịch Anh → Việt cho tiểu thuyết:
- Tên riêng giữ nguyên hoặc theo bảng tên của truyện; không tự đổi.
- "I/you/he/she" không cho biết quan hệ: chọn xưng hô theo cặp nhân vật có hướng (A nói với B khác B nói với A).
- Thành ngữ, tiếng lóng, cụm động từ: dịch theo nghĩa trong câu, không dịch từng chữ.
- Không bịa; nếu không chắc, nói rõ là chưa chắc.`;
const STYLE_KO = `Nguyên tắc dịch Hàn → Việt cho tiểu thuyết:
- Tên riêng theo bảng tên của truyện (phiên âm Latin hoặc Hán Việt); không tự đổi.
- Kính ngữ, đuôi câu và cách gọi (형, 선배, 님, 씨…) cho biết quan hệ: chọn xưng hô theo cặp nhân vật có hướng.
- Chủ ngữ hay bị lược: bổ sung theo ngữ cảnh, đừng để câu cụt.
- Từ gốc Hán: chỉ dùng âm Hán Việt khi từ đó quen dùng trong tiếng Việt.
- Không bịa; nếu không chắc, nói rõ là chưa chắc.`;
const STYLE: Record<Lang, string> = { zh: STYLE_ZH, en: STYLE_EN, ko: STYLE_KO };
const PAIR: Record<Lang, string> = { zh: 'Trung → Việt', en: 'Anh → Việt', ko: 'Hàn → Việt' };
const FIELDS: Record<Lang, string> = {
  zh: '"hanviet": "âm Hán Việt", "pinyin": "..."',
  en: '"hanviet": "", "pinyin": "phiên âm IPA"',
  ko: '"hanviet": "âm Hán Việt nếu là từ gốc Hán, không thì để trống", "pinyin": "phiên âm Latin"',
};

export interface LookupResult {
  hanviet?: string;
  pinyin?: string;
  meaning?: string;
  in_context?: string;
  suggestions?: string[];
  note?: string;
  raw?: string;
}

export async function aiLookup(
  s: AiSettings,
  term: string,
  context: string,
  opts: { chars: Character[]; glossary: GlossaryEntry[]; notes?: string; current?: string; lang?: Lang },
): Promise<LookupResult> {
  const lang = opts.lang ?? 'zh';
  const names = opts.chars.map((c) => `${c.zh[0]} = ${c.vi}`).join('; ');
  const related = opts.glossary.filter((g) => g.source && (term.includes(g.source) || g.source.includes(term))).slice(0, 8);
  const user = [
    `Cụm cần tra: 「${term}」`,
    context ? `Câu/đoạn chứa cụm:\n${context}` : '',
    opts.current ? `Bản dịch hiện tại của đoạn:\n${opts.current}` : '',
    names ? `Bảng tên nhân vật: ${names}` : '',
    related.length ? 'Chú thích đã có:\n' + related.map((g) => `- ${g.source}: ${g.retained} — ${g.meaning ?? ''}`).join('\n') : '',
    opts.notes ? `Quy ước riêng của truyện:\n${opts.notes}` : '',
    `Trả về DUY NHẤT một JSON: {${FIELDS[lang]}, "meaning": "nghĩa của cụm, giải nghĩa thành tố nếu hữu ích", "in_context": "nghĩa trong câu này", "suggestions": ["2–4 cách dịch, cách tự nhiên nhất đứng đầu"], "note": "điển cố/lưu ý, để trống nếu không có"}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  const answer = await chat(s, [
    { role: 'system', content: `Bạn là trợ lý tra cứu cho người hiệu đính bản dịch tiểu thuyết ${PAIR[lang]}. Trả lời ngắn gọn, chính xác, bằng tiếng Việt.\n` + STYLE[lang] },
    { role: 'user', content: user },
  ]);
  try {
    return extractJson<LookupResult>(answer);
  } catch {
    return { raw: answer };
  }
}

/** Đánh dấu lời thoại ⟦Qn⟧ và đại từ ngôi ba trong lời kể ⟦Rn⟧ để AI trả lời theo chỉ số. */
export function markParagraph(raw: string): { text: string; q: number; r: number } {
  const quotes = quoteSpans(raw);
  const narr = narrationSpans(raw, quotes);
  const inserts: Array<[number, string]> = [];
  quotes.forEach((sp, k) => inserts.push([Math.max(0, sp.s - 1), `⟦Q${k}⟧`]));
  let r = 0;
  for (const sp of narr)
    for (const m of thirdPersons(raw, sp.s, sp.e)) inserts.push([m.e, `⟦R${r++}⟧`]);
  inserts.sort((a, b) => b[0] - a[0]);
  let text = raw;
  for (const [pos, mark] of inserts) text = text.slice(0, pos) + mark + text.slice(pos);
  return { text, q: quotes.length, r };
}

const THIRD_NAME: Record<Lang, string> = { zh: '他/她', en: 'he/she/him/her', ko: '그/그녀' };

/**
 * Nhờ AI gán người nói/nghe cho từng lời thoại và người được chỉ cho từng đại từ ngôi ba trong lời kể.
 * Kết quả ghi vào seg.an; trả về số đoạn đã ghi.
 */
export async function aiAnalyzeChapter(s: AiSettings, ch: Chapter, chars: Character[], notes?: string, lang: Lang = 'zh'): Promise<{ paras: number; quotes: number; refs: number }> {
  const idx = new CharIndex(chars);
  const marked = ch.segs.map((seg) => markParagraph(seg.raw));
  const lines = marked.map((m, i) => `[${i}] ${m.text}`);
  const charList = chars.map((c) => `- ${c.id}: ${c.zh.join(' / ')} (${c.vi}${c.role ? ', ' + c.role : ''})`).join('\n');
  const model = s.modelAnalyze || s.model;
  const result = { paras: 0, quotes: 0, refs: 0 };
  const CHUNK = 90;
  for (let start = 0; start < lines.length; start += CHUNK) {
    const end = Math.min(lines.length, start + CHUNK);
    if (!marked.slice(start, end).some((m) => m.q || m.r)) continue;
    const ctxStart = Math.max(0, start - 12);
    const user = [
      'Danh sách nhân vật (id: các cách gọi):',
      charList,
      notes ? `Ghi chú về truyện:\n${notes}` : '',
      `Văn bản (mỗi đoạn có số trong ngoặc vuông). Lời thoại được đánh dấu ⟦Qn⟧ ngay trước dấu mở ngoặc; đại từ ngôi ba (${THIRD_NAME[lang]}) trong lời kể được đánh dấu ⟦Rn⟧ ngay sau đại từ.`,
      ctxStart < start ? `--- ngữ cảnh phía trước (không cần trả lời) ---\n${lines.slice(ctxStart, start).join('\n')}` : '',
      `--- cần gán: đoạn ${start} đến ${end - 1} ---\n${lines.slice(start, end).join('\n')}`,
      'Với mỗi ⟦Qn⟧: cho biết id người nói và id người nghe chính. Với mỗi ⟦Rn⟧: cho biết id nhân vật mà đại từ đó chỉ. Dùng "" khi là người ngoài danh sách hoặc không xác định được — không đoán bừa.',
      'Trả về DUY NHẤT một JSON dạng {"<số đoạn>": {"q": [["người nói","người nghe"], ...], "r": ["id", ...]}}. Chỉ liệt kê các đoạn có đánh dấu trong phần cần gán; số phần tử của q và r phải đúng bằng số ⟦Q⟧ và ⟦R⟧ của đoạn.',
    ]
      .filter(Boolean)
      .join('\n\n');
    const answer = await chat(s, [
      { role: 'system', content: `Bạn phân tích tiểu thuyết mạng ${LANG_INFO[lang].name}: xác định ai nói với ai và đại từ chỉ ai. Chỉ trả về JSON, không giải thích.` },
      { role: 'user', content: user },
    ], model, 300000);
    const json = extractJson<Record<string, { q?: unknown; r?: unknown }>>(answer);
    for (const [key, val] of Object.entries(json)) {
      const i = Number(key);
      if (!Number.isInteger(i) || i < start || i >= end || !val) continue;
      const seg = ch.segs[i];
      const m = marked[i];
      const an = { ...(seg.an ?? {}) };
      let touched = false;
      if (Array.isArray(val.q) && val.q.length === m.q && m.q > 0) {
        const old = seg.an?.q;
        an.q = (val.q as unknown[]).map((pair, k): QuoteAttr => {
          if (old?.[k]?.[3] === 'u') return old[k];
          const [sp, li] = Array.isArray(pair) ? pair : [];
          const spId = typeof sp === 'string' && idx.byId.has(sp) ? sp : null;
          const liId = typeof li === 'string' && idx.byId.has(li) ? li : null;
          return [spId, liId, spId ? 3 : 0, 'a'];
        });
        result.quotes += m.q;
        touched = true;
      }
      if (Array.isArray(val.r) && val.r.length === m.r && m.r > 0) {
        an.r = (val.r as unknown[]).map((id) => (typeof id === 'string' && idx.byId.has(id) ? id : ''));
        result.refs += m.r;
        touched = true;
      }
      if (touched) {
        seg.an = an;
        result.paras++;
      }
    }
  }
  return result;
}
