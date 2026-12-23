// Web Worker: giữ từ điển và xử lý mọi thao tác nặng để giao diện không bị đơ.
import { Service } from '../backend/service';
import { IdbHost } from './idb';

interface Msg {
  type: 'init' | 'call';
  id?: number;
  base?: string;
  method?: string;
  url?: string;
  body?: unknown;
}

const scope = self as unknown as { postMessage(m: unknown): void; onmessage: ((e: MessageEvent<Msg>) => void) | null };
let service: Service | null = null;
const waiting: Msg[] = [];

async function run(m: Msg) {
  try {
    const result = await service!.handle(m.method!, m.url!, m.body);
    scope.postMessage({ id: m.id, ok: true, result });
  } catch (e) {
    scope.postMessage({ id: m.id, ok: false, error: String((e as Error)?.message ?? e) });
  }
}

scope.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'init') {
    service = new Service(new IdbHost(m.base!), (p) => scope.postMessage({ progress: p }));
    for (const w of waiting.splice(0)) void run(w);
    return;
  }
  if (!service) waiting.push(m);
  else void run(m);
};
