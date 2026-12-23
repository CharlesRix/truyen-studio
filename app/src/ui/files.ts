// Chọn file / thư mục, kéo thả và tải file xuống — thay cho hộp duyệt ổ đĩa của bản server.
import type { ExportFile, Upload } from './api';

function fromInput(list: FileList | null): Upload[] {
  return [...(list ?? [])].map((f) => ({ name: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name, data: f }));
}

/** Mở hộp chọn file của hệ điều hành. directory = chọn cả thư mục (kèm thư mục con). */
export function pickFiles(opt: { multiple?: boolean; directory?: boolean; accept?: string } = {}): Promise<Upload[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = !!opt.multiple || !!opt.directory;
    if (opt.accept) input.accept = opt.accept;
    if (opt.directory) (input as HTMLInputElement & { webkitdirectory: boolean }).webkitdirectory = true;
    input.style.display = 'none';
    let settled = false;
    const done = (files: Upload[]) => {
      if (settled) return;
      settled = true;
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => done(fromInput(input.files)));
    input.addEventListener('cancel', () => done([]));
    document.body.appendChild(input);
    input.click();
  });
}

interface FsEntry {
  isFile: boolean;
  isDirectory: boolean;
  fullPath: string;
  file(ok: (f: File) => void, err: (e: unknown) => void): void;
  createReader(): { readEntries(ok: (list: FsEntry[]) => void, err: (e: unknown) => void): void };
}

async function walk(entry: FsEntry, out: Upload[]): Promise<void> {
  if (entry.isFile) {
    const file = await new Promise<File>((ok, err) => entry.file(ok, err));
    out.push({ name: entry.fullPath.replace(/^\//, ''), data: file });
    return;
  }
  const reader = entry.createReader();
  // readEntries trả về từng mẻ (thường 100 mục) — gọi tới khi rỗng.
  for (;;) {
    const batch = await new Promise<FsEntry[]>((ok, err) => reader.readEntries(ok, err));
    if (!batch.length) break;
    for (const e of batch) await walk(e, out);
  }
}

/** Lấy mọi file từ một lần kéo thả, kể cả khi thả cả thư mục. */
export async function filesFromDrop(dt: DataTransfer): Promise<Upload[]> {
  const entries = [...dt.items]
    .filter((i) => i.kind === 'file')
    .map((i) => ((i as unknown as { webkitGetAsEntry?: () => FsEntry | null }).webkitGetAsEntry?.() ?? null) as FsEntry | null);
  if (entries.some((e) => e)) {
    const out: Upload[] = [];
    for (const e of entries) if (e) await walk(e, out).catch(() => {});
    if (out.length) return out;
  }
  return fromInput(dt.files);
}

export function saveFile(file: ExportFile) {
  const url = URL.createObjectURL(new Blob([file.data as BlobPart], { type: file.mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function fmtBytes(n: number): string {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' KB';
  if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
  return (n / 1024 / 1024 / 1024).toFixed(2) + ' GB';
}

export const DOC_ACCEPT = '.txt,.md,.docx,.doc,.zip';
