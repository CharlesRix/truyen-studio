// Ghi mục "Tính năng" của README gốc từ nội dung nút Hướng dẫn trong app, để hai nơi luôn khớp nhau.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GUIDE } from '../src/ui/guide/features';
import { issueUrl } from '../src/ui/guide/links';

const START = '<!-- tinh-nang: sinh bằng `npm run huong-dan`, đừng sửa tay -->';
const END = '<!-- /tinh-nang -->';
export const README = fileURLToPath(new URL('../../README.md', import.meta.url));

export function featureSection(): string {
  const out: string[] = [];
  for (const g of GUIDE) {
    out.push(`### ${g.title}`, '');
    for (const f of g.items) {
      out.push(
        '<details>',
        `<summary><b>${f.title}</b>: ${f.what}</summary>`,
        '',
        ...f.steps.map((s, i) => `${i + 1}. ${s.text}`),
        '',
        `Làm thử trong app: **Hướng dẫn** (F1) → **${f.title}** → **Làm thử từng bước**. [Hỏi về phần này](${issueUrl('hoi-cach-dung', f.title)})`,
        '',
        '</details>',
        '',
      );
    }
  }
  return out.join('\n').trim();
}

export function withFeatures(readme: string): string {
  const text = readme.replace(/\r\n/g, '\n');
  const a = text.indexOf(START);
  const b = text.indexOf(END);
  if (a < 0 || b < a) throw new Error('README.md thiếu hai dòng đánh dấu mục tính năng.');
  return `${text.slice(0, a)}${START}\n\n${featureSection()}\n\n${text.slice(b)}`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(README, withFeatures(readFileSync(README, 'utf8')), 'utf8');
  console.log('Đã cập nhật mục Tính năng trong README.md');
}
