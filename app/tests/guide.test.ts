import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { README, withFeatures } from '../scripts/huong-dan';
import { FEATURES } from '../src/ui/guide/features';
import { TOOLS, WORKSPACES } from '../src/ui/shell/workspaces';

test('hướng dẫn: mã không trùng, chỉ mở không gian và khung có thật', () => {
  expect(new Set(FEATURES.map((f) => f.id)).size).toBe(FEATURES.length);
  const acts = FEATURES.flatMap((f) => [f.go, ...f.steps.flatMap((s) => (s.go ? [s.go] : []))]);
  for (const a of acts) {
    if (a.panel) expect(TOOLS.map((t) => t[0])).toContain(a.panel);
    if (a.ws) expect(WORKSPACES.map((w) => w.id)).toContain(a.ws);
  }
});

test('mục Tính năng trong README khớp với hướng dẫn trong app', () => {
  const now = readFileSync(README, 'utf8').replace(/\r\n/g, '\n');
  expect(now, 'chạy "npm run huong-dan" để cập nhật').toBe(withFeatures(now));
});
