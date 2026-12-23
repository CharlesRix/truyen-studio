// Bảng lệnh Ctrl+K: gõ không dấu để tìm chương, không gian, khung, thao tác.
import { Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store';

export interface Command {
  id: string;
  group: string;
  label: string;
  hint?: string;
  run: () => void;
}

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase();
const MAX = 60;

export function Palette({ commands }: { commands: Command[] }) {
  const chapters = useStore((s) => s.proj?.project.chapters);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const close = () => useStore.getState().setPalette(false);

  const list = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    const hit = (s: string) => {
      const t = norm(s);
      return words.every((w) => t.includes(w));
    };
    const out = commands.filter((c) => hit(c.label + ' ' + (c.hint ?? '')));
    const no = /^\d+$/.test(q.trim()) ? Number(q.trim()) : null;
    const chs: Command[] = [];
    if (words.length)
      for (const c of chapters ?? []) {
        if (chs.length >= MAX) break;
        const cmd: Command = { id: 'ch' + c.id, group: 'Chương', label: c.title, hint: `chương ${c.id}`, run: () => void useStore.getState().openChapter(c.id) };
        if (c.id === no) chs.unshift(cmd);
        else if (hit(c.title)) chs.push(cmd);
      }
    return no !== null ? [...chs, ...out] : [...out, ...chs];
  }, [q, commands, chapters]);

  useEffect(() => setAt(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [at]);
  const pick = (c: Command | undefined) => {
    if (!c) return;
    close();
    c.run();
  };

  return (
    <div className="pal-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="pal" role="dialog" aria-label="Bảng lệnh">
        <div className="pal-in">
          <Search size={18} />
          <input
            autoFocus
            value={q}
            placeholder="Gõ tên chương, số chương hoặc tên lệnh"
            role="combobox"
            aria-expanded="true"
            aria-controls="pal-list"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (list.length) setAt((at + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length);
              } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault();
                pick(list[at]);
              } else if (e.key === 'Escape') {
                e.stopPropagation();
                close();
              }
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <div className="pal-list" id="pal-list" role="listbox" ref={listRef}>
          {list.map((c, n) => (
            <div key={c.id}>
              {c.group !== list[n - 1]?.group && <div className="menu-h">{c.group}</div>}
              <button role="option" aria-selected={n === at} tabIndex={-1} className={`pal-item${n === at ? ' on' : ''}`} onMouseMove={() => n !== at && setAt(n)} onClick={() => pick(c)}>
                <span className="grow">{c.label}</span>
                {c.hint && <span className="muted small">{c.hint}</span>}
              </button>
            </div>
          ))}
          {!list.length && <div className="pane-empty">Không có chương hay lệnh nào khớp “{q}”.</div>}
        </div>
      </div>
    </div>
  );
}
