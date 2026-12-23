// Từ điển dịch của truyện: tên riêng, cụm riêng (VietPhrase), gợi ý tên riêng. (Ghi chú nằm ở khung "Sổ tay".)
import { X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { LANG_INFO } from '../../core/lang/lang';
import { api } from '../api';
import { saveFile } from '../files';
import { run, useLang, useStore } from '../store';

type Tab = 'names' | 'vp' | 'suggest';

export function Dictionary() {
  const proj = useStore((s) => s.proj);
  const lang = useLang();
  const vpName = lang === 'zh' ? 'VietPhrase' : 'Cụm từ';
  const [tab, setTab] = useState<Tab>('names');
  const [q, setQ] = useState('');
  const [k, setK] = useState('');
  const [v, setV] = useState('');
  const [cands, setCands] = useState<Array<{ zh: string; count: number; hv: string }> | null>(null);

  const rows = useMemo(() => {
    if (!proj || tab === 'suggest') return [];
    const src = tab === 'names' ? proj.names : proj.vp;
    const t = q.trim().toLowerCase();
    return t ? src.filter(([a, b]) => a.toLowerCase().includes(t) || b.toLowerCase().includes(t)) : src;
  }, [proj, tab, q]);

  if (!proj) return <div className="pane-empty">Chưa mở truyện.</div>;
  const st = useStore.getState();

  const setEntry = async (dict: 'names' | 'vp', key: string, value: string) => {
    const r = await run(() => api.setDict(dict, key, value));
    if (r) {
      st.patchProject({ names: r.names, vp: r.vp });
      await st.reloadChapter();
    }
  };
  const title = (s: string) => s.replace(/(^|\s)(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('vi'));
  const add = () => {
    if (tab === 'suggest' || !k.trim() || !v.trim()) return;
    void setEntry(tab, k.trim(), v.trim());
    setK('');
    setV('');
  };

  return (
    <div className="panel" data-guide="dict">
      <div className="tabs">
        <button className={tab === 'names' ? 'on' : ''} onClick={() => setTab('names')}>Tên riêng ({proj.names.length})</button>
        <button className={tab === 'vp' ? 'on' : ''} onClick={() => setTab('vp')}>{vpName} ({proj.vp.length})</button>
        <button className={tab === 'suggest' ? 'on' : ''} onClick={() => setTab('suggest')}>Gợi ý tên</button>
      </div>
      {tab !== 'suggest' && (
        <div className="panel-bar">
          <input className="grow" placeholder="Lọc…" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn sm" onClick={() => st.openTables('names')} title="Nhập cả bảng từ Excel, CSV hoặc dán từ bảng tính">Nhập bảng…</button>
          <button className="btn sm" title="Tải bảng hiện có dạng CSV (mở được bằng Excel)" onClick={async () => { const r = await run(() => api.exportTables(tab, 'csv')); if (r) saveFile(r.file); }}>Xuất</button>
        </div>
      )}
      <div className="scroll pad">
        {tab !== 'suggest' && (
          <>
            <div className="row add-row">
              <input className="zh" placeholder={LANG_INFO[lang].term} value={k} onChange={(e) => setK(e.target.value)} />
              <span>=</span>
              <input className="grow" placeholder="tiếng Việt (nhiều nghĩa cách nhau bằng /)" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
              <button className="btn sm primary" disabled={!k.trim() || !v.trim()} onClick={add}>Thêm</button>
            </div>
            <p className="muted small">
              {tab === 'names' ? 'Tên riêng của truyện luôn thắng mọi từ điển khác khi dịch.' : lang === 'zh' ? 'VietPhrase của truyện được ưu tiên hơn VietPhrase chung khi cụm dài bằng hoặc hơn.' : 'Cụm từ của truyện được ưu tiên hơn từ điển chung.'} Sửa trực tiếp trong ô rồi rời ô để lưu.
            </p>
            <table className="tbl">
              <tbody>
                {rows.slice(0, 500).map(([key, value]) => (
                  <tr key={key}>
                    <td className="zh" style={{ width: '34%' }}>{key}</td>
                    <td><input defaultValue={value} onBlur={(e) => e.target.value.trim() !== value && setEntry(tab, key, e.target.value.trim())} /></td>
                    <td style={{ width: 24 }}><button className="link danger" title="Xoá mục" onClick={() => setEntry(tab, key, '')}><X size={14} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 500 && <p className="muted small">Đang hiện 500/{rows.length} mục — lọc để thu hẹp.</p>}
            {!rows.length && <p className="muted">Chưa có mục nào. Thêm từng mục ở trên, hoặc bấm “Nhập bảng…” để đưa cả bảng từ Excel/CSV vào.</p>}
          </>
        )}
        {tab === 'suggest' && (
          <>
            <p className="muted small">Quét toàn bộ raw, tìm {lang === 'zh' ? 'các cụm 2–4 chữ hay đứng trước động từ nói/nghĩ mà chưa có trong từ điển' : lang === 'en' ? 'các từ viết hoa giữa câu lặp lại nhiều lần' : 'các cụm lặp lại nhiều lần mà không có trong từ điển'} — thường là tên nhân vật.</p>
            <button className="btn sm" onClick={async () => setCands((await run(() => api.nameCandidates()))?.candidates ?? [])}>Quét tên riêng</button>
            {cands && !cands.length && <p className="muted">Không thấy cụm nào đáng ngờ.</p>}
            <table className="tbl">
              <tbody>
                {cands?.map((c) => (
                  <tr key={c.zh}>
                    <td className="zh">{c.zh}</td>
                    <td>{title(c.hv) || c.zh}</td>
                    <td className="muted">{c.count} lần</td>
                    <td><button className="btn sm" onClick={() => (setEntry('names', c.zh, title(c.hv) || c.zh), setCands(cands.filter((x) => x.zh !== c.zh)))}>+ Tên riêng</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </div>
  );
}
