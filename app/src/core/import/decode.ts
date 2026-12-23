// Giải mã file văn bản: BOM → UTF-8 chặt → dò UTF-16 / GB18030 / Big5 / EUC-KR / Windows-1258.
// Chỉ dùng TextDecoder có sẵn nên chạy được cả trong trình duyệt lẫn Node.

// Những chữ rất hay gặp: bản giản thể giải mã đúng sẽ có nhiều chữ ở tập đầu,
// bản phồn thể (Big5) sẽ có nhiều chữ ở tập sau.
const COMMON_SIMP = new Set('的一是不了在人有我他这个们中来上大为和国地到以说时要就出会可也你对生能而子那得于着下自之年过发后作里用道行所然家种事成方多经么去法学如都同现当没动面起看定天分还进好小部其些主样理心她本前开但因只从想实');
const COMMON_TRAD = new Set('的一是不了在人有我他這個們中來上大為和國地到以說時要就出會可也你對生能而子那得於著下自之年過發後作裡用道行所然家種事成方多經麼去法學如都同現當沒動面起看定天分還進好小部其些主樣理心她本前開但因只從想實');
const COMMON_KO = new Set('이다는을를가에의은고하지그나도로서한있었아기사리자시어대해인라만게들일으정스보여과주부수전마제신장무것내말안');

function decode(bytes: Uint8Array, label: string): string {
  return new TextDecoder(label).decode(bytes);
}

function score(text: string, common: Set<string>): number {
  let hit = 0;
  let bad = 0;
  for (const ch of text) {
    if (ch === '�') bad++;
    else if (common.has(ch)) hit++;
  }
  return hit - bad * 20;
}

export function decodeText(buf: Uint8Array): { text: string; encoding: string } {
  const b = buf;
  if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return { text: decode(b.subarray(3), 'utf-8'), encoding: 'utf-8-bom' };
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return { text: decode(b.subarray(2), 'utf-16le'), encoding: 'utf-16le' };
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return { text: decode(b.subarray(2), 'utf-16be'), encoding: 'utf-16be' };
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(b), encoding: 'utf-8' };
  } catch {}
  // UTF-16 không BOM: nhiều byte 0 xen kẽ.
  const sample = b.subarray(0, Math.min(b.length, 200_000));
  const head = sample.subarray(0, Math.min(sample.length, 4096));
  let zeroOdd = 0;
  let zeroEven = 0;
  for (let i = 0; i < head.length; i++) if (head[i] === 0) i % 2 ? zeroOdd++ : zeroEven++;
  if (zeroOdd > head.length / 8) return { text: decode(b, 'utf-16le'), encoding: 'utf-16le' };
  if (zeroEven > head.length / 8) return { text: decode(b, 'utf-16be'), encoding: 'utf-16be' };
  // Văn bản Latin (tiếng Việt mã cũ) có ít byte cao; văn bản Trung gần như toàn byte cao.
  let high = 0;
  for (let i = 0; i < sample.length; i++) if (sample[i] >= 0x80) high++;
  if (high < sample.length * 0.3) return { text: decode(b, 'windows-1258').normalize('NFC'), encoding: 'windows-1258' };
  const gb = score(decode(sample, 'gb18030'), COMMON_SIMP);
  const big5 = score(decode(sample, 'big5'), COMMON_TRAD);
  const kr = score(decode(sample, 'euc-kr'), COMMON_KO);
  const enc = kr > gb && kr > big5 ? 'euc-kr' : big5 > gb ? 'big5' : 'gb18030';
  return { text: decode(b, enc), encoding: enc };
}
