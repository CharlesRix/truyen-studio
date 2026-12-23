// So sánh hai phiên bản của một đoạn theo từ.

export interface DiffPart {
  /** '=' giữ nguyên · '+' có ở bản mới · '-' chỉ có ở bản cũ */
  t: '=' | '+' | '-';
  x: string;
}

const WORD = /\s+|[\p{L}\p{M}\p{N}]+|[^\s\p{L}\p{M}\p{N}]/gu;

export function wordDiff(oldText: string, newText: string): DiffPart[] {
  if (oldText === newText) return oldText ? [{ t: '=', x: oldText }] : [];
  const a = oldText.match(WORD) ?? [];
  const b = newText.match(WORD) ?? [];
  // Cắt phần đầu và cuối giống nhau để bảng quy hoạch động nhỏ lại.
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  const am = a.slice(pre, a.length - suf);
  const bm = b.slice(pre, b.length - suf);
  const out: DiffPart[] = [];
  const push = (t: DiffPart['t'], x: string) => {
    if (!x) return;
    const last = out[out.length - 1];
    if (last && last.t === t) last.x += x;
    else out.push({ t, x });
  };
  push('=', a.slice(0, pre).join(''));
  const n = am.length;
  const m = bm.length;
  if (n * m > 4_000_000) {
    push('-', am.join(''));
    push('+', bm.join(''));
  } else {
    const W = m + 1;
    const dp = new Uint16Array((n + 1) * W);
    for (let i = n - 1; i >= 0; i--)
      for (let j = m - 1; j >= 0; j--)
        dp[i * W + j] = am[i] === bm[j] ? dp[(i + 1) * W + j + 1] + 1 : Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1]);
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
      if (am[i] === bm[j]) {
        push('=', am[i]);
        i++;
        j++;
      } else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) push('-', am[i++]);
      else push('+', bm[j++]);
    }
    while (i < n) push('-', am[i++]);
    while (j < m) push('+', bm[j++]);
  }
  push('=', a.slice(a.length - suf).join(''));
  return out;
}
