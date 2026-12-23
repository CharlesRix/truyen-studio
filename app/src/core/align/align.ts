// Căn đoạn raw ↔ bản dịch bằng quy hoạch động (độ dài + mốc ngoặc kép + tên riêng).
import { quoteSpans } from '../dialogue/quotes';
import { countHangul, rawIncludes } from '../lang/lang';
import { countHan } from '../text';
import type { Segment } from '../types';

export interface AlignUnit {
  /** [bắt đầu, kết thúc) trong danh sách đoạn raw. */
  r: [number, number];
  /** [bắt đầu, kết thúc) trong danh sách đoạn dịch. */
  v: [number, number];
}

const MOVES: Array<[number, number]> = [
  [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [1, 2], [1, 3], [1, 0], [0, 1],
];

function zhLen(s: string): number {
  return s.replace(/\s/g, '').length;
}

/** Bỏ các dòng bản gốc lẫn trong bản dịch (ví dụ file xen raw và bản Việt); raw chữ Latin thì so trùng cả dòng. */
export function dropSourceLines(paras: string[], raw: string[] = []): string[] {
  const same = new Set(raw.filter((r) => /[A-Za-z]+\W+[A-Za-z]+\W+[A-Za-z]+/.test(r)));
  return paras.filter((p) => (countHan(p) + countHangul(p)) / Math.max(1, p.length) < 0.3 && !same.has(p));
}

export function alignParagraphs(raw: string[], vi: string[], names: Array<[string, string]> = []): AlignUnit[] {
  const n = raw.length;
  const m = vi.length;
  if (n === m) return raw.map((_, i) => ({ r: [i, i + 1], v: [i, i + 1] }) as AlignUnit);
  if (!n || !m) return n ? [{ r: [0, n], v: [0, 0] }] : [];

  const rl = raw.map(zhLen);
  const vl = vi.map((s) => s.length);
  const rq = raw.map((s) => quoteSpans(s).length);
  const vq = vi.map((s) => quoteSpans(s).length);
  const rStartQ = raw.map((s) => /^[“「『"]/.test(s));
  const vStartQ = vi.map((s) => /^["“]/.test(s));
  const viLower = vi.map((s) => s.toLowerCase());
  const nm = names.filter(([z, v]) => z.length >= 2 && v).map(([z, v]) => [z, v.toLowerCase()] as [string, string]);
  const rNames = raw.map((s) => nm.filter(([z]) => rawIncludes(s, z)).map(([, v]) => v));
  const ratio = vl.reduce((a, b) => a + b, 0) / Math.max(1, rl.reduce((a, b) => a + b, 0));

  const pre = (arr: number[]) => {
    const p = [0];
    for (const x of arr) p.push(p[p.length - 1] + x);
    return p;
  };
  const prl = pre(rl);
  const pvl = pre(vl);
  const prq = pre(rq);
  const pvq = pre(vq);

  const cost = (i: number, a: number, j: number, b: number): number => {
    if (a === 0 || b === 0) return 3.2;
    const zl = prl[i + a] - prl[i];
    const vll = pvl[j + b] - pvl[j];
    const x = Math.log((vll + 8) / (ratio * zl + 8));
    let c = x * x * 4 + 0.35 * (a + b - 2);
    if (rStartQ[i] !== vStartQ[j]) c += 0.6;
    c += Math.min(1.5, Math.abs(prq[i + a] - prq[i] - (pvq[j + b] - pvq[j])) * 0.2);
    let total = 0;
    let found = 0;
    for (let k = i; k < i + a; k++)
      for (const v of rNames[k]) {
        total++;
        for (let q = j; q < j + b; q++)
          if (viLower[q].includes(v)) {
            found++;
            break;
          }
      }
    if (total) c += 0.9 * (1 - found / total);
    return c;
  };

  const INF = 1e18;
  const W = m + 1;
  const f = new Float64Array((n + 1) * W).fill(INF);
  const back = new Int8Array((n + 1) * W).fill(-1);
  f[0] = 0;
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= m; j++) {
      const cur = f[i * W + j];
      if (cur >= INF) continue;
      for (let k = 0; k < MOVES.length; k++) {
        const [a, b] = MOVES[k];
        if (i + a > n || j + b > m) continue;
        const c = cur + cost(i, a, j, b);
        const t = (i + a) * W + j + b;
        if (c < f[t]) {
          f[t] = c;
          back[t] = k;
        }
      }
    }
  const units: AlignUnit[] = [];
  let i = n;
  let j = m;
  while (i > 0 || j > 0) {
    const k = back[i * W + j];
    if (k < 0) break;
    const [a, b] = MOVES[k];
    units.push({ r: [i - a, i], v: [j - b, j] });
    i -= a;
    j -= b;
  }
  return units.reverse();
}

/** Ghi kết quả căn đoạn vào lớp `layer` của các segment. */
export function applyAlignment(segs: Segment[], vi: string[], units: AlignUnit[], layer: string): void {
  for (const s of segs) {
    delete s.t[layer];
    if (s.mg) delete s.mg[layer];
  }
  let lastSeg = -1;
  let pending = '';
  for (const u of units) {
    const text = vi.slice(u.v[0], u.v[1]).join('\n');
    if (u.r[0] === u.r[1]) {
      // Đoạn dịch không có raw tương ứng: nối vào đoạn trước (hoặc chờ đoạn sau).
      if (lastSeg >= 0) segs[lastSeg].t[layer] = (segs[lastSeg].t[layer] ? segs[lastSeg].t[layer] + '\n' : '') + text;
      else pending += (pending ? '\n' : '') + text;
      continue;
    }
    const first = segs[u.r[0]];
    first.t[layer] = (pending ? pending + '\n' : '') + text;
    pending = '';
    if (text)
      for (let k = u.r[0] + 1; k < u.r[1]; k++) {
        (segs[k].mg ??= {})[layer] = 1;
      }
    lastSeg = u.r[0];
  }
  for (const s of segs) if (s.mg && !Object.keys(s.mg).length) delete s.mg;
}
