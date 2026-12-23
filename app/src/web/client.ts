// Cầu nối giữa giao diện và Web Worker (thay cho các lời gọi HTTP tới server cũ).
import type { ProgressInfo } from '../backend/service';

let worker: Worker | null = null;
let seq = 1;
const pending = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
const progressSubs = new Set<(p: ProgressInfo) => void>();

function start(): Worker {
  const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name: 'truyen-studio' });
  w.onmessage = (e: MessageEvent) => {
    const m = e.data;
    if (m.progress) {
      for (const fn of progressSubs) fn(m.progress);
      return;
    }
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    if (m.ok) p.resolve(m.result);
    else p.reject(new Error(m.error));
  };
  w.onerror = (e) => {
    const err = new Error('Lõi xử lý gặp lỗi: ' + (e.message || 'không rõ'));
    for (const p of pending.values()) p.reject(err);
    pending.clear();
  };
  w.postMessage({ type: 'init', base: new URL('.', document.baseURI).href });
  return w;
}

export function rpc<T>(method: string, url: string, body?: unknown): Promise<T> {
  worker ??= start();
  const id = seq++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker!.postMessage({ type: 'call', id, method, url, body });
  });
}

export function onProgress(fn: (p: ProgressInfo) => void): () => void {
  progressSubs.add(fn);
  return () => {
    progressSubs.delete(fn);
  };
}
