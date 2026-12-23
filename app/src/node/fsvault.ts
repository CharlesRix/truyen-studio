// Két lưu trên đĩa (thư mục .qtp) — dùng cho các script Node: nhập dữ liệu có sẵn, đóng gói .qtpkg.
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Src } from '../backend/docs';
import type { Vault } from '../backend/vault';

export class FsVault implements Vault {
  constructor(public readonly dir: string) {}
  private full(p: string) {
    return path.join(this.dir, ...p.split('/'));
  }
  async read(p: string) {
    try {
      return await readFile(this.full(p), 'utf8');
    } catch {
      return undefined;
    }
  }
  async write(p: string, text: string) {
    const f = this.full(p);
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, text, 'utf8');
  }
  async remove(p: string) {
    await rm(this.full(p), { force: true });
  }
  async list(prefix = '') {
    const out: string[] = [];
    const walk = async (rel: string) => {
      let names: string[];
      try {
        names = await readdir(path.join(this.dir, rel));
      } catch {
        return;
      }
      for (const n of names.sort()) {
        const r = rel ? rel + '/' + n : n;
        if ((await stat(path.join(this.dir, r))).isDirectory()) await walk(r);
        else if (r.startsWith(prefix)) out.push(r);
      }
    };
    await walk('');
    return out;
  }
}

/** Các file trong một thư mục (không đệ quy) dưới dạng nguồn nhập. */
export async function dirSrcs(dir: string): Promise<Src[]> {
  const names = (await readdir(dir)).sort();
  return names.map((n) => ({ name: n, bytes: async () => new Uint8Array(await readFile(path.join(dir, n))) }));
}
