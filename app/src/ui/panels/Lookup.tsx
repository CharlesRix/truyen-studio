// Tra cứu: nghĩa từ các từ điển, thêm tên riêng/cụm riêng/chú thích, hỏi AI.
import { useEffect, useState } from 'react';
import { LANG_INFO } from '../../core/lang/lang';
import { api, type LookupEntry, type ScopedNote } from '../api';
import { newNote } from '../notes';
import { run, useLang, useStore } from '../store';

type AiResult = { hanviet?: string; pinyin?: string; meaning?: string; in_context?: string; suggestions?: string[]; note?: string; raw?: string };

export function Lookup() {
  const query = useStore((s) => s.lookup);
  const hasProject = useStore((s) => !!s.proj);
  const lang = useLang();
  const vpName = lang === 'zh' ? 'VietPhrase' : 'Cụm từ';
  const [q, setQ] = useState('');
  const [hv, setHv] = useState('');
  const [entries, setEntries] = useState<LookupEntry[]>([]);
  const [gl, setGl] = useState<ScopedNote[]>([]);
  const [key, setKey] = useState('');
  const [val, setVal] = useState('');
  const [ai, setAi] = useState<AiResult | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const load = async (text: string) => {
    const t = text.trim();
    setQ(t);
    setAi(null);
    if (!t) {
      setEntries([]);
      setHv('');
      return;
    }
    const r = await run(() => api.lookup(t));
    if (!r) return;
    setHv(r.hv);
    setEntries(r.entries);
    setGl(r.glossary ?? []);
    // Mặc định khoá để thêm: cụm khớp dài nhất, giá trị: Hán Việt viết hoa.
    const first = r.entries.find((e) => e.dict !== 'CC-CEDICT' && e.dict !== 'Phiên âm');
    const k = r.lang !== 'zh' ? r.key : first && first.key.length > 1 ? first.key : t.length <= 6 ? t : t.slice(0, 2);
    setKey(k);
    setVal('');
  };
  useEffect(() => {
    if (query) load(query.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query?.n]);

  const [keyHv, setKeyHv] = useState('');
  useEffect(() => {
    let alive = true;
    if (!key) return setKeyHv('');
    api.lookup(key).then((r) => alive && setKeyHv(r.hv)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [key]);
  const title = (s: string) => s.replace(/(^|\s)(\p{L})/gu, (_, a, b) => a + b.toLocaleUpperCase('vi'));

  /** Tên tiếng Anh thường giữ nguyên; tên Hán, Hàn lấy theo phiên âm. */
  const suggest = title(keyHv) || (lang === 'en' ? key : '');
  const add = async (dict: 'names' | 'vp') => {
    const value = val.trim() || (dict === 'names' ? suggest : keyHv);
    if (!key || !value) return;
    const r = await run(() => api.setDict(dict, key, value), `Đã thêm ${key} = ${value} vào ${dict === 'names' ? 'Tên riêng' : vpName} của truyện.`);
    if (r) {
      const st = useStore.getState();
      st.patchProject({ names: r.names, vp: r.vp });
      await st.reloadChapter();
      load(q);
    }
  };
  /** Mở hộp thoại sổ tay, điền sẵn cụm đang tra, vị trí đang đứng và kết quả AI nếu có. */
  const addNote = () => {
    if (!key) return;
    newNote(key, val.trim() || suggest, {
      hv: keyHv,
      ...(ai?.meaning ? { meaning: ai.meaning } : {}),
      ...(ai?.in_context ? { context: ai.in_context } : {}),
      ...(ai?.note ? { note: ai.note } : {}),
    });
  };
  const askAi = async () => {
    const st = useStore.getState();
    const seg = query ? st.chapter?.segs[query.seg] : undefined;
    setAiBusy(true);
    const r = await run(() => api.aiLookup(key || q, query?.context ?? '', seg?.t[st.proj?.project.settings.targetLayer ?? 'edit']));
    setAiBusy(false);
    if (r) setAi(r.result);
  };

  const groups = new Map<string, LookupEntry[]>();
  for (const e of entries) (groups.get(e.key) ?? groups.set(e.key, []).get(e.key)!).push(e);

  return (
    <div className="panel lookup">
      <div className="panel-bar">
        <input className="grow zh" placeholder={`Gõ hoặc dán ${LANG_INFO[lang].term}`} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && load(q)} />
        <button className="btn sm" onClick={() => load(q)}>Tra</button>
      </div>
      <div className="scroll pad">
        {!q && <p className="muted">Bấm vào một từ ở dòng {LANG_INFO[lang].tag.raw} hoặc {LANG_INFO[lang].tag.vp} để xem nghĩa. Bôi đen ở dòng {LANG_INFO[lang].tag.raw} để tra cả cụm.</p>}
        {q && (
          <>
            <div className="lk-head">
              <span className="zh big">{q}</span>
              <span className="hv">{hv}</span>
            </div>
            {hasProject && (
              <div className="lk-add">
                <input className="zh" value={key} onChange={(e) => setKey(e.target.value)} title="Cụm trong bản gốc" />
                <span>=</span>
                <input className="grow" value={val} onChange={(e) => setVal(e.target.value)} placeholder={suggest || 'nghĩa tiếng Việt'} />
                <div className="row">
                  <button className="btn sm primary" onClick={() => add('names')} title="Thêm vào Names của truyện (ưu tiên cao nhất khi dịch)">+ Name</button>
                  <button className="btn sm" onClick={() => add('vp')} title="Thêm vào từ điển cụm của truyện">+ {vpName}</button>
                  <button className="btn sm" onClick={addNote} title="Ghi vào sổ tay từ điển của bạn: nghĩa, ghi chú, chương đang đọc (kèm kết quả AI nếu có)">＋ Sổ tay</button>
                  <button className="btn sm" onClick={askAi} disabled={aiBusy}>{aiBusy ? 'Đang hỏi AI…' : 'Hỏi AI'}</button>
                </div>
              </div>
            )}
            {ai && (
              <div className="ai-box">
                <div className="ai-title">AI giải nghĩa</div>
                {ai.raw ? (
                  <pre>{ai.raw}</pre>
                ) : (
                  <>
                    {(ai.hanviet || ai.pinyin) && <div><b>{ai.hanviet}</b> <span className="muted">{ai.pinyin}</span></div>}
                    {ai.meaning && <div>{ai.meaning}</div>}
                    {ai.in_context && <div><span className="muted">Trong câu: </span>{ai.in_context}</div>}
                    {!!ai.suggestions?.length && (
                      <div className="sugs">
                        {ai.suggestions.map((s, i) => (
                          <button key={i} className="sug" title="Dùng làm nghĩa để thêm vào từ điển" onClick={() => setVal(s)}>{s}</button>
                        ))}
                      </div>
                    )}
                    {ai.note && <div className="muted">{ai.note}</div>}
                  </>
                )}
              </div>
            )}
            {gl.map((g) => (
              <div key={g.scope + g.id} className="gl-hit" title="Mục trong sổ tay của bạn — bấm để sửa" onClick={() => { const { scope, ...entry } = g; useStore.getState().editNote({ entry, scope, from: scope }); }}>
                <span className={`badge ${g.scope === 'global' ? 'd-name' : 'd-vp'}`}>sổ tay {g.scope === 'global' ? 'chung' : 'truyện'}</span> <b className="zh">{g.source}</b> — {g.retained}
                <div className="muted">{[g.meaning, g.context].filter(Boolean).join(' · ')}</div>
              </div>
            ))}
            {[...groups.entries()].map(([k, list]) => (
              <div key={k} className="lk-group">
                <button className="lk-key zh" onClick={() => setKey(k)} title="Dùng cụm này để thêm vào từ điển">{k}</button>
                {list.map((e, i) => (
                  <div key={i} className="lk-entry">
                    <span className={`badge d-${e.dict.startsWith('Names') ? 'name' : e.dict.startsWith('CC') ? 'ce' : 'vp'}`}>{e.dict}</span>
                    <span className="lk-val">
                      {e.dict.startsWith('CC') || !e.value.includes('/')
                        ? e.value || <i className="muted">(bỏ trống — không dịch)</i>
                        : e.value.split('/').map((m, n) => (
                            <button key={n} className="sug" onClick={() => (setKey(k), setVal(m))}>{m}</button>
                          ))}
                    </span>
                  </div>
                ))}
              </div>
            ))}
            {!entries.length && <p className="muted">Không có mục nào trong từ điển cho cụm này.</p>}
          </>
        )}
      </div>
    </div>
  );
}
