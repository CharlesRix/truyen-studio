// Nhân vật (đại từ ngôi ba cố định) và bảng xưng hô có hướng.
import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { AddressRule, Character } from '../../core/types';
import { api } from '../api';
import { saveFile } from '../files';
import { run, useLang, useStore } from '../store';

const COLORS = ['#b0432f', '#2f6f8f', '#5b7a2a', '#8a5aa8', '#b07a1e', '#3d8a7a', '#a34a6f', '#56627a'];
const list = (s: string) => s.split(/[,，;；/]/).map((x) => x.trim()).filter(Boolean);

export function Characters() {
  const lang = useLang();
  const proj = useStore((s) => s.proj);
  const [chars, setChars] = useState<Character[]>([]);
  const [rules, setRules] = useState<AddressRule[]>([]);
  const [pool, setPool] = useState('');
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!proj || dirty) return;
    setChars(proj.chars);
    setRules(proj.address);
    setPool(proj.project.settings.thirdPool.join(', '));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proj?.chars, proj?.address, proj?.dir]);

  if (!proj) return <div className="pane-empty">Chưa mở truyện.</div>;
  const upC = (i: number, p: Partial<Character>) => (setChars(chars.map((c, n) => (n === i ? { ...c, ...p } : c))), setDirty(true));
  const upR = (i: number, p: Partial<AddressRule>) => (setRules(rules.map((r, n) => (n === i ? { ...r, ...p } : r))), setDirty(true));

  const save = async () => {
    const clean = chars.filter((c) => c.vi.trim() && c.zh.length);
    const ids = new Set(clean.map((c) => c.id));
    const cleanRules = rules.filter((r) => ids.has(r.speaker) && ids.has(r.listener));
    const ok =
      (await run(() => api.saveChars(clean))) &&
      (await run(() => api.saveAddress(cleanRules))) &&
      (await run(() => api.saveProjectSettings({ settings: { thirdPool: list(pool) } }), 'Đã lưu nhân vật và bảng xưng hô.'));
    if (ok) {
      setDirty(false);
      const st = useStore.getState();
      await st.reloadProject();
      await st.reloadChapter();
    }
  };
  const addChar = () => {
    const id = 'c' + Date.now().toString(36);
    setChars([...chars, { id, zh: [], vi: '', viAlt: [], role: 'phụ', third: '', color: COLORS[chars.length % COLORS.length] }]);
    setDirty(true);
  };
  const addRule = () => {
    if (chars.length < 2) return;
    setRules([...rules, { id: 'r' + Date.now().toString(36), speaker: chars[0].id, listener: chars[1].id, self: '', other: '', selfFrom: [], otherFrom: ['ngươi'], enabled: true }]);
    setDirty(true);
  };

  return (
    <div className="panel" data-guide="chars">
      <div className="panel-bar">
        <span className="grow" />
        <button className="btn sm" disabled={dirty} onClick={() => useStore.getState().openTables('chars')} title="Nhập bảng nhân vật / xưng hô từ Excel, CSV hoặc dán từ bảng tính">Nhập bảng…</button>
        <button className="btn sm" title="Tải bảng nhân vật và xưng hô dạng Excel để sửa rồi nhập lại" onClick={async () => { const r = await run(() => api.exportTables('chars', 'xlsx')); if (r) saveFile(r.file); }}>Xuất</button>
        {dirty && <span className="badge warn">chưa lưu</span>}
        <button className="btn sm primary" disabled={!dirty} onClick={save}>Lưu</button>
      </div>
      <div className="scroll pad">
        <h4>Nhân vật</h4>
        <p className="muted small">“Ngôi ba” là đại từ cố định dùng trong lời kể (y, hắn, cậu…). Để trống nếu không cần theo dõi nhân vật đó. Cách gọi trong raw cách nhau bằng dấu phẩy, tên đầy đủ đứng đầu.</p>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr><th></th><th>Tên Việt</th><th>Trong raw</th><th>Cách gọi khác (Việt)</th><th>Vai</th><th>Ngôi ba</th><th></th></tr>
            </thead>
            <tbody>
              {chars.map((c, i) => (
                <tr key={c.id}>
                  <td><input type="color" value={c.color ?? '#56627a'} onChange={(e) => upC(i, { color: e.target.value })} title="Màu tên trong văn bản" /></td>
                  <td><input value={c.vi} onChange={(e) => upC(i, { vi: e.target.value })} placeholder="Thẩm Từ Thu" /></td>
                  <td><input className="zh" defaultValue={c.zh.join('，')} onBlur={(e) => upC(i, { zh: list(e.target.value) })} placeholder={{ zh: '沈辞秋，阿辞', en: 'Kael Vorn, Kael', ko: '김도현, 도현' }[lang]} /></td>
                  <td><input defaultValue={c.viAlt.join(', ')} onBlur={(e) => upC(i, { viAlt: list(e.target.value) })} placeholder="A Từ" /></td>
                  <td>
                    <input value={c.role} onChange={(e) => upC(i, { role: e.target.value })} list="roles" style={{ width: 64 }} />
                  </td>
                  <td><input value={c.third} onChange={(e) => upC(i, { third: e.target.value.trim() })} style={{ width: 56 }} placeholder="—" /></td>
                  <td><button className="link danger" onClick={() => (setChars(chars.filter((_, n) => n !== i)), setDirty(true))} title="Xoá nhân vật"><X size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <datalist id="roles"><option value="công" /><option value="thụ" /><option value="phụ" /></datalist>
        </div>
        <button className="btn sm" onClick={addChar}>+ Thêm nhân vật</button>
        <label className="field">
          <span>Đại từ khác cũng cần quy về đại từ cố định (ví dụ: cậu, gã, anh ta)</span>
          <input value={pool} onChange={(e) => (setPool(e.target.value), setDirty(true))} placeholder="để trống nếu chỉ đổi giữa các đại từ đã gắn ở trên" />
        </label>

        <h4>Xưng hô theo cặp (có hướng)</h4>
        <p className="muted small">Mỗi dòng: khi <i>người nói</i> nói với <i>người nghe</i>, các “từ cần đổi” trong lời thoại sẽ được đề xuất đổi thành cách gọi mong muốn. Việc đổi luôn qua bảng “Duyệt thay đổi”.</p>
        {rules.map((r, i) => (
          <div key={r.id} className={`rule-card${r.enabled ? '' : ' off'}`}>
            <div className="row">
              <label className="chk"><input type="checkbox" checked={r.enabled} onChange={(e) => upR(i, { enabled: e.target.checked })} /> bật</label>
              <select value={r.speaker} onChange={(e) => upR(i, { speaker: e.target.value })}>{chars.map((c) => <option key={c.id} value={c.id}>{c.vi || '(chưa đặt tên)'}</option>)}</select>
              <span>nói với</span>
              <select value={r.listener} onChange={(e) => upR(i, { listener: e.target.value })}>{chars.map((c) => <option key={c.id} value={c.id}>{c.vi || '(chưa đặt tên)'}</option>)}</select>
              <span className="grow" />
              <button className="link danger" onClick={() => (setRules(rules.filter((_, n) => n !== i)), setDirty(true))}><X size={14} /></button>
            </div>
            <div className="grid2">
              <label className="field"><span>Gọi đối phương là</span><input value={r.other} onChange={(e) => upR(i, { other: e.target.value })} placeholder="huynh" /></label>
              <label className="field"><span>Từ cần đổi (gọi đối phương)</span><input defaultValue={r.otherFrom.join(', ')} onBlur={(e) => upR(i, { otherFrom: list(e.target.value) })} placeholder="ngươi, cậu" /></label>
              <label className="field"><span>Tự xưng là</span><input value={r.self} onChange={(e) => upR(i, { self: e.target.value })} placeholder="(giữ nguyên)" /></label>
              <label className="field"><span>Từ cần đổi (tự xưng)</span><input defaultValue={r.selfFrom.join(', ')} onBlur={(e) => upR(i, { selfFrom: list(e.target.value) })} placeholder="tôi" /></label>
              <label className="field"><span>Từ chương</span><input type="number" value={r.chFrom ?? ''} onChange={(e) => upR(i, { chFrom: e.target.value ? Number(e.target.value) : undefined })} /></label>
              <label className="field"><span>Đến chương</span><input type="number" value={r.chTo ?? ''} onChange={(e) => upR(i, { chTo: e.target.value ? Number(e.target.value) : undefined })} /></label>
            </div>
            <label className="field"><span>Ghi chú</span><input value={r.note ?? ''} onChange={(e) => upR(i, { note: e.target.value })} /></label>
          </div>
        ))}
        <button data-guide="add-rule" className="btn sm" onClick={addRule} disabled={chars.length < 2}>+ Thêm quy tắc xưng hô</button>
      </div>
    </div>
  );
}
