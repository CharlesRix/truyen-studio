// Mục từ của EnViet.txt / KoViet.txt: "{pos:漢字~dạng,dạng} nghĩa/nghĩa ‖ {pos} nghĩa".
// File người dùng tự soạn chỉ cần "từ=nghĩa/nghĩa", không có nhãn từ loại.

export type Pos = 'n' | 'v' | 'a' | 'd' | 'm' | 'p' | 'u' | 'g' | 'c' | 'i' | 't' | 'e' | 'b' | 'f' | 'x';

export interface Sense {
  pos: Pos;
  hanja: string;
  forms: string[];
  vi: string[];
}

export const POS_LABEL: Record<Pos, string> = {
  n: 'danh từ', v: 'động từ', a: 'tính từ', d: 'trạng từ', m: 'định từ', p: 'đại từ', u: 'số từ', g: 'giới từ', c: 'liên từ', i: 'thán từ', t: 'trợ từ', e: 'vĩ tố', b: 'trợ động từ', f: 'phụ tố', x: '',
};

const HEAD = /^\{([a-z])(?::([^~}]*))?(?:~([^}]*))?\}\s*/;

export function parseEntry(value: string): Sense[] {
  return value.split(' ‖ ').map((part) => {
    const m = HEAD.exec(part);
    return {
      pos: (m && m[1] in POS_LABEL ? m[1] : 'x') as Pos,
      hanja: m?.[2] ?? '',
      forms: m?.[3] ? m[3].split(',') : [],
      vi: (m ? part.slice(m[0].length) : part).split('/').map((x) => x.trim()).filter(Boolean),
    };
  });
}
