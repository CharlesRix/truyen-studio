// Tách văn bản thành chương.
import { splitParagraphs } from '../text';

export interface RawChapter {
  title: string;
  paras: string[];
}

const HEADING =
  /^(?:第\s*[零〇一二两三四五六七八九十百千0-9０-９]+\s*[章回卷节節集幕]|(?:Chương|Hồi|Quyển)\s+\d+|楔子|序章|序言|引子|尾声|尾聲|后记|後記|番外)(?:[\s:：.、—-].{0,50})?$/i;

const EN_NUM = '(?:\\d{1,5}|[ivxlc]{1,7}|(?:twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[- ](?:one|two|three|four|five|six|seven|eight|nine))?|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)';
/** Chapter 12: Tên chương · Chapter Twelve · Ch. 12 – Tên · Episode 3. */
const EN_CHAPTER = new RegExp(`^(?:chapter|chap\\.?|ch\\.|episode|ep\\.)\\s*(${EN_NUM})(?=$|[\\s:.\\-–—|)\\]])\\s*[:.\\-–—|)\\]]*\\s*(.*)$`, 'i');
const EN_PART = /^(?:(prologue|foreword|preface)|(epilogue|afterword)|(side stor(?:y|ies)|extra(?: chapter)?|interlude|bonus chapter)(?:\s+\d+)?)(?:\s*[:\-–—]\s*(.*))?$/i;
/** 제3화 · 3화. Tên · 제 12 장 Tên. */
const KO_CHAPTER = /^(?:제\s*)?(\d{1,5})\s*(?:화|장|회|편)(?=$|[\s:.\-–—)\]>])[\s:.\-–—)\]>]*(.*)$/;
const KO_PART = /^(?:(프롤로그|서장|서문)|(에필로그|종장|작가의 말|후기)|(외전|번외)(?:\s*\d+\s*(?:화|편)?)?)(?:[\s:.\-–—]+(.{0,40}))?$/;

/** Dòng tiêu đề chương tiếng Anh/Hàn: loại (số chương, mở đầu, kết, ngoại truyện) và tên chương. */
export function foreignHeading(line: string): { part: 'no' | 'pro' | 'epi' | 'side'; no?: string; name: string } | null {
  const s = line.replace(/^[#=*\s<\[〈《【「-]+|[=*\s>\]〉》】」-]+$/g, '');
  if (!s || s.length > 80) return null;
  const c = EN_CHAPTER.exec(s) ?? KO_CHAPTER.exec(s);
  if (c) {
    const name = c[2].trim();
    // "Chapter two of the book was boring." và "3장 정도 읽었다." là câu văn, không phải tiêu đề.
    if (/^[a-z]/.test(name) && !/[:\-–—|]/.test(s.slice(0, s.length - name.length))) return null;
    if (/(?:[다요죠까]\.|[,;])$/.test(name) || (/[.]$/.test(name) && name.split(' ').length > 6)) return null;
    return { part: 'no', no: c[1], name };
  }
  const p = EN_PART.exec(s) ?? KO_PART.exec(s);
  if (p && !/(?:[다요]\.|[,;])$/.test(p[4] ?? '')) return { part: p[1] ? 'pro' : p[2] ? 'epi' : 'side', name: (p[4] ?? '').trim() };
  return null;
}

export function isHeading(line: string): boolean {
  return (line.length <= 60 && HEADING.test(line)) || !!foreignHeading(line);
}

/**
 * Văn bản tiếng Anh xuống dòng cứng giữa câu (kiểu Project Gutenberg): các đoạn cách nhau bằng
 * dòng trống, mỗi đoạn trải trên nhiều dòng. Nối lại thành một dòng mỗi đoạn.
 */
export function unwrapLines(text: string): string {
  const lines = text.split(/\r?\n/);
  const full = lines.filter((l) => l.trim());
  if (full.length < 12 || lines.length - full.length < full.length * 0.05) return text;
  const wrapped = full.filter((l) => l.length <= 90 && l.length >= 45 && !/[.!?"”’:*]\s*$/.test(l)).length;
  if (wrapped < full.length * 0.4) return text;
  return text
    .split(/\r?\n[ \t]*\r?\n/)
    .map((block) => {
      const ls = block.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      // Khối ngắn từng dòng (thơ, danh sách) thì giữ nguyên.
      return ls.length > 1 && ls.slice(0, -1).every((l) => l.length >= 40) ? ls.join(' ') : ls.join('\n');
    })
    .join('\n\n');
}

/** Tách theo dòng tiêu đề chương; không có tiêu đề thì coi cả văn bản là một chương. */
export function splitChapters(text: string, fallbackTitle = 'Chương 1'): RawChapter[] {
  const paras = splitParagraphs(text);
  const out: RawChapter[] = [];
  let cur: RawChapter | null = null;
  for (const p of paras) {
    if (isHeading(p)) {
      cur = { title: p, paras: [p] };
      out.push(cur);
    } else {
      if (!cur) {
        cur = { title: fallbackTitle, paras: [] };
        out.push(cur);
      }
      cur.paras.push(p);
    }
  }
  return out.filter((c) => c.paras.length);
}

/** Lấy số chương từ tên file kiểu chuong_012.txt, 12.txt, c12.txt. */
export function chapterNoFromName(name: string): number | null {
  const m = /(\d+)(?=\D*$)/.exec(name.replace(/\.[^.]+$/, ''));
  return m ? Number(m[1]) : null;
}
