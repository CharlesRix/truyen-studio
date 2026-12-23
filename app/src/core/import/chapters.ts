// Tách văn bản thành chương.
import { splitParagraphs } from '../text';

export interface RawChapter {
  title: string;
  paras: string[];
}

const HEADING =
  /^(?:第\s*[零〇一二两三四五六七八九十百千0-9０-９]+\s*[章回卷节節集幕]|(?:Chương|Hồi|Quyển)\s+\d+|楔子|序章|序言|引子|尾声|尾聲|后记|後記|番外)(?:[\s:：.、—-].{0,50})?$/i;

export function isHeading(line: string): boolean {
  return line.length <= 60 && HEADING.test(line);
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
