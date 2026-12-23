// Cài đặt: kết nối AI (một chạm), từ điển, truyện, lưu trữ.
import { useEffect, useRef, useState } from 'react';
import { LANG_INFO, LANGS, type Lang } from '../core/lang/lang';
import type { AiSettings } from '../core/types';
import { api } from './api';
import { DropZone, Modal } from './dialogs';
import { fmtBytes, saveFile } from './files';
import { connectorHello, connectorPair, native, pickModel, probeLocal, PROVIDERS, type ConnectorInfo, type LocalProxy, type ProxyStatus } from './native';
import { run, useStore, type SettingsTab } from './store';

/** Lưu địa chỉ + khoá, tải danh sách model và tự chọn model nếu chưa có. Trả về danh sách model. */
async function adoptEndpoint(baseUrl: string, apiKey: string, cur: AiSettings): Promise<{ ai: AiSettings; models: string[] }> {
  let ai: AiSettings = { ...cur, baseUrl, apiKey };
  await api.saveSettings({ ai });
  const { models } = await api.aiModels();
  if (!models.includes(ai.model)) ai = { ...ai, model: pickModel(models) };
  if (ai.modelAnalyze && !models.includes(ai.modelAnalyze)) ai = { ...ai, modelAnalyze: '' };
  await api.saveSettings({ ai });
  await useStore.getState().refreshApp();
  return { ai, models };
}

function AiTab() {
  const app = useStore((s) => s.app);
  const st = useStore.getState();
  const [ai, setAi] = useState<AiSettings>(app?.ai ?? { baseUrl: '', apiKey: '', model: '', modelAnalyze: '', temperature: 0.2 });
  const [models, setModels] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState<ProxyStatus | null>(null);
  const [hello, setHello] = useState<ConnectorInfo | null>(null);
  const [local, setLocal] = useState<LocalProxy[]>([]);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const alive = useRef(true);
  const connected = !!(app?.ai.baseUrl && app.ai.model);

  const adopt = async (baseUrl: string, apiKey: string, what: string) => {
    setBusy('Đang kiểm tra kết nối…');
    try {
      const r = await adoptEndpoint(baseUrl, apiKey, ai);
      setAi({ ...r.ai, apiKey: r.ai.apiKey ? '••••' : '' });
      setModels(r.models);
      setMsg(r.models.length ? `${what}: sẵn sàng với ${r.models.length} model, đang dùng “${r.ai.model}”.` : `${what}: đã kết nối nhưng chưa có model nào — hãy đăng nhập ít nhất một tài khoản.`);
    } catch (e) {
      setMsg('Chưa kết nối được: ' + (e as Error).message);
    }
    setBusy('');
  };

  const scan = async () => {
    if (native) return;
    const [h, l] = await Promise.all([connectorHello(), probeLocal()]);
    if (!alive.current) return;
    setHello(h);
    setLocal(l);
  };
  useEffect(() => {
    alive.current = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    if (native) {
      const tick = () => native!.ai.status().then((s) => alive.current && setStatus(s)).catch(() => {});
      tick();
      timer = setInterval(tick, 3000);
    } else scan();
    if (app?.ai.baseUrl) api.aiModels().then((r) => alive.current && setModels(r.models)).catch(() => {});
    return () => {
      alive.current = false;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nativeDo = async (label: string, fn: () => Promise<ProxyStatus>) => {
    setBusy(label);
    setMsg('');
    try {
      const s = await fn();
      setStatus(s);
      if (s.error) setMsg(s.error);
      return s;
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy('');
    }
  };
  const adoptNative = async (what: string) => {
    const ep = await native!.ai.endpoint();
    await adopt(ep.baseUrl, ep.apiKey, what);
  };
  const login = async (provider: string, label: string) => {
    setBusy(`Đang chờ bạn đăng nhập ${label} trong trình duyệt vừa mở…`);
    setMsg('');
    try {
      const r = await native!.ai.login(provider);
      setStatus(r.status);
      if (!r.ok) return setMsg(r.error || 'Đăng nhập chưa xong.');
      await adoptNative(`Đã đăng nhập ${label}`);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const saveManual = async () => (await run(() => api.saveSettings({ ai }))) && st.refreshApp();
  const loadModels = async () => {
    await saveManual();
    const r = await run(() => api.aiModels());
    if (r) {
      setModels(r.models);
      if (!r.models.length) st.toast('info', 'Máy chủ không trả về model nào.');
    }
  };
  const doTest = async () => {
    setMsg('Đang thử…');
    await saveManual();
    try {
      const r = await api.aiTest();
      setMsg(`Kết nối tốt (${r.ms} ms): ${r.answer}`);
    } catch (e) {
      setMsg('Lỗi: ' + (e as Error).message);
    }
  };
  const setModel = async (patch: Partial<AiSettings>) => {
    const next = { ...ai, ...patch };
    setAi(next);
    await api.saveSettings({ ai: patch });
    await st.refreshApp();
  };

  return (
    <>
      <div className={`conn-state${connected ? ' ok' : ''}`}>
        <b>{connected ? 'AI đã sẵn sàng' : 'Chưa kết nối AI'}</b>
        <span className="muted small">{connected ? `${app!.ai.model} · ${app!.ai.baseUrl}` : 'App vẫn dịch và hiệu đính bình thường; AI chỉ dùng để tra từ khó và phân tích người nói.'}</span>
      </div>

      {native && status && (
        <div className="conn-card">
          <h4>Đăng nhập tài khoản</h4>
          {!status.installed && (
            <>
              <p className="muted small">
                Lần đầu cần cài bộ kết nối tài khoản (CLIProxyAPI, mã nguồn mở). App tự tải bản phát hành mới nhất từ GitHub (github.com/router-for-me/CLIProxyAPI, khoảng 15–30 MB), tự sinh khoá và cổng, rồi chạy ngầm chỉ trên máy bạn.
              </p>
              <div className="row">
                <button className="btn primary" disabled={!!busy} onClick={() => nativeDo('Đang tải và cài bộ kết nối…', () => native!.ai.install())}>Tải và cài tự động</button>
                <button className="btn" disabled={!!busy} onClick={() => nativeDo('', () => native!.ai.choose())}>Tôi đã có sẵn file cli-proxy-api…</button>
              </div>
            </>
          )}
          {status.installed && !status.running && (
            <div className="row">
              <span className="muted small grow">Bộ kết nối đã cài {status.version && `(${status.version})`} nhưng chưa chạy.</span>
              <button className="btn primary" disabled={!!busy} onClick={() => nativeDo('Đang khởi động…', () => native!.ai.start())}>Khởi động</button>
            </div>
          )}
          {status.running && (
            <>
              <p className="muted small">Bấm một nút, đăng nhập trong trình duyệt vừa mở, xong là dùng được — khoá và địa chỉ do app tự lo.</p>
              <div className="row wrap">
                {PROVIDERS.filter((p) => status.providers.includes(p.id)).map((p) => (
                  <button key={p.id} className="btn primary" disabled={!!busy} title={p.hint} onClick={() => login(p.id, p.label)}>Đăng nhập {p.label}</button>
                ))}
              </div>
              {!!status.accounts.length && (
                <table className="tbl">
                  <tbody>
                    {status.accounts.map((a) => (
                      <tr key={a.name}>
                        <td>{PROVIDERS.find((p) => p.id === a.provider)?.label ?? a.provider}</td>
                        <td>{a.email || a.name}</td>
                        <td className="muted small">{a.status ?? ''}</td>
                        <td style={{ width: 40 }}><button className="link danger" disabled={!!busy} onClick={() => confirm(`Gỡ tài khoản ${a.email || a.name} khỏi app?`) && nativeDo('', () => native!.ai.removeAccount(a.name))}>gỡ</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="row">
                <span className="muted small grow">Đang chạy ở cổng {status.port} {status.version && `· ${status.version}`}</span>
                {!!status.accounts.length && <button className="btn sm" disabled={!!busy} onClick={() => adoptNative('Bộ kết nối')}>Dùng các tài khoản này</button>}
                {busy.startsWith('Đang chờ') && <button className="btn sm" onClick={() => native!.ai.cancelLogin()}>Huỷ đăng nhập</button>}
              </div>
            </>
          )}
        </div>
      )}

      {!native && (
        <div className="conn-card">
          <h4>Kết nối nhanh</h4>
          {hello ? (
            <div className="row">
              <span className="grow">Thấy <b>Truyện Studio bản máy tính</b> đang mở trên máy này{hello.accounts ? ` (${hello.accounts} tài khoản đã đăng nhập)` : ' (chưa đăng nhập tài khoản nào)'}.</span>
              <button className="btn primary" disabled={!!busy} onClick={async () => {
                setBusy('Hãy bấm “Cho phép” trong cửa sổ Truyện Studio bản máy tính…');
                try {
                  const ep = await connectorPair();
                  await adopt(ep.baseUrl, ep.apiKey, 'Đã kết nối với bản máy tính');
                } catch (e) {
                  setMsg('Chưa kết nối được: ' + (e as Error).message);
                  setBusy('');
                }
              }}>Kết nối</button>
            </div>
          ) : (
            <p className="muted small">
              Trang web không tự đăng nhập hộ được tài khoản ChatGPT / Claude / Gemini. Cách đơn giản nhất: mở <b>Truyện Studio bản máy tính</b> (file exe), vào Cài đặt → AI và bấm “Đăng nhập”; sau đó quay lại đây bấm “Dò lại” — trang web sẽ dùng chung tài khoản đó, không phải nhập khoá hay địa chỉ.
            </p>
          )}
          {local.map((p) => (
            <div className="row" key={p.baseUrl}>
              <span className="grow">Thấy <b>{p.name}</b> đang chạy tại {p.baseUrl.replace('/v1', '')}{p.needsKey ? ' — cần khoá API của proxy:' : '.'}</span>
              {p.needsKey && <input type="password" placeholder="khoá API" autoComplete="off" value={keys[p.baseUrl] ?? ''} onChange={(e) => setKeys({ ...keys, [p.baseUrl]: e.target.value })} />}
              <button className="btn" disabled={!!busy || (p.needsKey && !keys[p.baseUrl])} onClick={() => adopt(p.baseUrl, keys[p.baseUrl] ?? '', p.name)}>Dùng</button>
            </div>
          ))}
          <div className="row end"><button className="btn sm" disabled={!!busy} onClick={scan}>Dò lại</button></div>
        </div>
      )}

      {busy && <div className="busy">{busy}</div>}
      {msg && <div className="log">{msg}</div>}

      {connected && !!models.length && (
        <div className="grid2">
          <label className="field">
            <span>Model tra cứu từ khó</span>
            <select value={ai.model} onChange={(e) => setModel({ model: e.target.value })}>
              {!models.includes(ai.model) && <option value={ai.model}>{ai.model}</option>}
              {models.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Model phân tích người nói</span>
            <select value={ai.modelAnalyze} onChange={(e) => setModel({ modelAnalyze: e.target.value })}>
              <option value="">(dùng model tra cứu)</option>
              {models.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </label>
        </div>
      )}

      <details className="adv">
        <summary>Nhập tay địa chỉ và khoá (API chính thức hoặc proxy khác)</summary>
        <div className="row">
          {app?.presets.map((p) => (
            <button key={p.name} className="btn sm" onClick={() => setAi({ ...ai, baseUrl: p.baseUrl })}>{p.name}</button>
          ))}
        </div>
        <label className="field"><span>Địa chỉ (base URL, tương thích OpenAI)</span><input value={ai.baseUrl} onChange={(e) => setAi({ ...ai, baseUrl: e.target.value })} placeholder="https://api.openai.com/v1" /></label>
        <label className="field"><span>Khoá API</span><input type="password" value={ai.apiKey} onChange={(e) => setAi({ ...ai, apiKey: e.target.value })} placeholder="để trống nếu máy chủ không yêu cầu" autoComplete="off" /></label>
        <div className="grid2">
          <label className="field"><span>Model tra cứu</span><input value={ai.model} onChange={(e) => setAi({ ...ai, model: e.target.value })} list="models" /></label>
          <label className="field"><span>Model phân tích người nói (trống = dùng model trên)</span><input value={ai.modelAnalyze} onChange={(e) => setAi({ ...ai, modelAnalyze: e.target.value })} list="models" /></label>
        </div>
        <datalist id="models">{models.map((m) => <option key={m} value={m} />)}</datalist>
        <div className="row">
          <button className="btn" onClick={loadModels}>Tải danh sách model</button>
          <button className="btn" onClick={doTest}>Thử kết nối</button>
          <span className="grow" />
          <button className="btn primary" onClick={async () => (await saveManual()) !== undefined && st.toast('ok', 'Đã lưu cài đặt AI.')}>Lưu</button>
        </div>
      </details>
      <p className="muted small">
        Lưu ý: dùng tài khoản thuê bao (ChatGPT, Claude, Gemini) qua proxy bên thứ ba có thể trái điều khoản của nhà cung cấp và tài khoản có thể bị hạn chế; dùng khoá API chính thức thì không vướng điều này. Khoá được lưu trong trình duyệt của riêng bạn.
      </p>
    </>
  );
}

function DictTab() {
  const app = useStore((s) => s.app)!;
  const st = useStore.getState();
  const [busy, setBusy] = useState(false);
  const act = async (fn: () => Promise<typeof app | undefined>) => {
    setBusy(true);
    const s = await fn();
    setBusy(false);
    if (s) {
      useStore.setState({ app: s });
      await st.reloadChapter();
    }
  };
  return (
    <>
      <p className="muted small">
        Bộ từ điển gốc đi kèm app. Bạn có thể nạp thêm file định dạng Quick Translator của riêng mình — chúng được lưu trong trình duyệt và được ưu tiên hơn bộ gốc khi trùng mục. App nhận theo tên file. Truyện Trung: VietPhrase*.txt, Names*.txt, ChinesePhienAmWords.txt, Pronouns.txt, LuatNhan.txt / rule.txt; để tra nghĩa: LacViet*.txt, ThieuChuu*.txt, Babylon*.txt, cedict*.txt. Truyện Anh: EnViet*.txt hoặc AnhViet*.txt. Truyện Hàn: KoViet*.txt. Mỗi dòng là “từ=nghĩa/nghĩa”. Từ điển Anh, Hàn chỉ nạp khi mở truyện tiếng đó.
      </p>
      <DropZone
        busy={busy}
        accept=".txt,.zip"
        folder={false}
        hint="Thả file từ điển .txt (hoặc .zip chứa chúng) vào đây để nạp thêm"
        onFiles={(files) =>
          act(async () => {
            const r = await run(() => api.addDicts(files), (x) => (x.added.length ? `Đã nạp: ${x.added.join(', ')}.` : 'Không có file nào được nhận.') + (x.skipped.length ? ` Bỏ qua (tên không đúng quy ước): ${x.skipped.join(', ')}.` : ''));
            return r?.state;
          })
        }
      />
      {app.dictError && <div className="log err">{app.dictError}</div>}
      <table className="tbl">
        <thead><tr><th>File</th><th>Dùng làm</th><th>Truyện</th><th>Cỡ</th><th>Nguồn</th><th></th></tr></thead>
        <tbody>
          {app.dictFiles.map((f) => (
            <tr key={(f.user ? 'u:' : 'b:') + f.name} className={f.off ? 'off' : ''}>
              <td>{f.name}</td>
              <td className="muted small">{f.label}</td>
              <td className="muted small">{f.langs.map((l) => LANG_INFO[l].tag.raw).join(', ')}</td>
              <td className="muted small">{fmtBytes(f.size)}</td>
              <td className="muted small">{f.user ? 'của bạn' : 'bộ gốc'}</td>
              <td>
                {f.user ? (
                  <button className="link danger" disabled={busy} onClick={() => confirm(`Gỡ ${f.name}?`) && act(() => run(() => api.removeDict(f.name)))}>gỡ</button>
                ) : (
                  <button className="link" disabled={busy} onClick={() => act(() => run(() => api.toggleDict(f.name, !f.off)))}>{f.off ? 'bật lại' : 'tắt'}</button>
                )}
              </td>
            </tr>
          ))}
          {!app.dictFiles.length && <tr><td colSpan={6} className="muted">Chưa có file từ điển nào.</td></tr>}
        </tbody>
      </table>
      <p className="muted small">
        Đang dùng: {app.lang === 'zh' ? 'VietPhrase' : LANG_INFO[app.lang].dict} {app.dict.vp.toLocaleString('vi')} mục
        {app.lang === 'zh' && ` · Names ${app.dict.names.toLocaleString('vi')} · ${app.dict.rules.toLocaleString('vi')} luật nhân`}
        {app.lang !== 'en' && ` · phiên âm ${app.dict.hv.toLocaleString('vi')} chữ`}
        {app.dict.extras.map((e) => ` · ${e.name} ${e.size.toLocaleString('vi')}`).join('')}.
      </p>
      <div className="row end"><button className="btn" disabled={busy} onClick={() => act(() => run(() => api.reloadDict(), 'Đã nạp lại từ điển.'))}>Nạp lại</button></div>
    </>
  );
}

function ProjectTab() {
  const proj = useStore((s) => s.proj)!;
  const st = useStore.getState();
  const [ps, setPs] = useState(proj.project.settings);
  const [name, setName] = useState(proj.project.name);
  const [layers, setLayers] = useState(proj.project.layers);
  const zh = (ps.lang ?? 'zh') === 'zh';
  return (
    <>
      <label className="field"><span>Tên truyện</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field">
        <span>Ngôn ngữ gốc</span>
        <select value={ps.lang ?? 'zh'} onChange={(e) => setPs({ ...ps, lang: e.target.value as Lang })}>
          {LANGS.map((l) => <option key={l} value={l}>{LANG_INFO[l].name[0].toUpperCase() + LANG_INFO[l].name.slice(1)}</option>)}
        </select>
      </label>
      <div className="grid2">
        {zh && <>
        <label className="field">
          <span>Số trong luật nhân</span>
          <select value={ps.engine.numberStyle} onChange={(e) => setPs({ ...ps, engine: { ...ps.engine, numberStyle: e.target.value as 'words' | 'digits' } })}>
            <option value="words">Viết bằng chữ (ba vạn)</option>
            <option value="digits">Số Ả Rập (30000)</option>
          </select>
        </label>
        <label className="field">
          <span>Ưu tiên khi dịch</span>
          <select value={ps.engine.nameFirst ? '1' : '0'} onChange={(e) => setPs({ ...ps, engine: { ...ps.engine, nameFirst: e.target.value === '1' } })}>
            <option value="0">Cụm dài nhất (Names thắng khi bằng nhau)</option>
            <option value="1">Names chung luôn thắng VietPhrase</option>
          </select>
        </label>
        </>}
        <label className="field">
          <span>Ngoặc kép chuẩn</span>
          <select value={ps.quoteStyle} onChange={(e) => setPs({ ...ps, quoteStyle: e.target.value as 'straight' | 'curly' })}>
            <option value="straight">Thẳng "…"</option>
            <option value="curly">Giữ nguyên (không ép)</option>
          </select>
        </label>
        <label className="field">
          <span>Dấu ngắt</span>
          <select value={ps.ellipsis} onChange={(e) => setPs({ ...ps, ellipsis: e.target.value as '...' | '…' })}>
            <option value="...">Ba dấu chấm ...</option>
            <option value="…">Ký tự …</option>
          </select>
        </label>
      </div>
      {zh && <label className="chk"><input type="checkbox" checked={ps.engine.useRules} onChange={(e) => setPs({ ...ps, engine: { ...ps.engine, useRules: e.target.checked } })} /> Dùng luật nhân khi dịch</label>}
      <label className="field">
        <span>Ghi chú văn phong gửi kèm cho AI (thể loại, giọng kể, quy ước riêng)</span>
        <textarea rows={4} value={ps.aiNotes ?? ''} onChange={(e) => setPs({ ...ps, aiNotes: e.target.value })} />
      </label>
      <div className="field">
        <span>Các lớp</span>
        <table className="tbl">
          <tbody>
            {layers.map((l, i) => (
              <tr key={l.id}>
                <td><input value={l.name} onChange={(e) => setLayers(layers.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)))} /></td>
                <td className="muted small">{{ raw: 'nguồn', hv: 'tính tự động', vp: 'tính tự động', vpall: 'tính tự động', text: 'văn bản' }[l.kind]}</td>
                <td>{l.kind === 'text' && l.id !== ps.targetLayer && <button className="link danger" onClick={() => confirm(`Bỏ lớp “${l.name}” khỏi truyện? Nội dung vẫn nằm trong dữ liệu chương nhưng không hiển thị nữa.`) && setLayers(layers.filter((x) => x.id !== l.id))}>bỏ</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row end">
        <button
          className="btn primary"
          onClick={async () => {
            const r = await run(() => api.saveProjectSettings({ settings: ps, name, layers }), 'Đã lưu cài đặt truyện.');
            if (r) {
              st.patchProject({ project: r.project });
              setLayers(r.project.layers);
              await st.refreshApp();
              await st.reloadChapter();
            }
          }}
        >
          Lưu
        </button>
      </div>
    </>
  );
}

function StorageTab() {
  const app = useStore((s) => s.app)!;
  const st = useStore.getState();
  const s = app.storage;
  const backup = async (id: string) => {
    const r = await run(() => api.packProject(id));
    if (r) saveFile(r.file);
  };
  return (
    <>
      <p className="muted small">
        Truyện, từ điển riêng và sổ tay được lưu trong bộ nhớ của trình duyệt này (IndexedDB), trên máy của bạn. Mỗi chương là một bản ghi riêng nên truyện vài nghìn chương vẫn mở nhanh. Dữ liệu không tự đồng bộ sang máy khác: muốn chuyển máy hoặc đề phòng xoá dữ liệu duyệt web, hãy tải gói sao lưu.
      </p>
      {s && (
        <>
          <div className="meter"><div style={{ width: Math.min(100, (100 * s.used) / (s.quota || 1)) + '%' }} /></div>
          <div className="row">
            <span className="grow">Đang dùng {fmtBytes(s.used)} trên tối đa khoảng {fmtBytes(s.quota)}.</span>
            {s.persisted ? (
              <span className="badge ok">đã được giữ lâu dài</span>
            ) : (
              <button className="btn sm" title="Xin trình duyệt không tự dọn dữ liệu của app khi ổ đĩa đầy" onClick={async () => {
                const r = await run(() => api.persist());
                if (r) {
                  useStore.setState({ app: r.state });
                  st.toast(r.persisted ? 'ok' : 'info', r.persisted ? 'Trình duyệt sẽ giữ dữ liệu lâu dài.' : 'Trình duyệt chưa đồng ý — thường cần đánh dấu trang hoặc cài app (PWA). Hãy sao lưu định kỳ.');
                }
              }}>Yêu cầu giữ dữ liệu lâu dài</button>
            )}
          </div>
        </>
      )}
      <h4>Sao lưu từng truyện</h4>
      <table className="tbl">
        <tbody>
          {app.projects.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td className="muted small">{p.chapters.toLocaleString('vi')} chương</td>
              <td className="muted small">{new Date(p.updated).toLocaleDateString('vi')}</td>
              <td style={{ width: 90 }}><button className="link" onClick={() => backup(p.id)}>tải .qtpkg</button></td>
            </tr>
          ))}
          {!app.projects.length && <tr><td className="muted">Chưa có truyện nào.</td></tr>}
        </tbody>
      </table>
      <h4>Sổ tay dùng chung</h4>
      <div className="row">
        <span className="grow muted small">Sổ tay chung không nằm trong gói .qtpkg của từng truyện — xuất riêng để sao lưu.</span>
        <button data-guide="notebook-backup" className="btn sm" onClick={async () => { const r = await run(() => api.exportNotes('global', 'json')); if (r) saveFile(r.file); }}>Tải sổ tay chung (.json)</button>
      </div>
    </>
  );
}

export function SettingsDialog() {
  const app = useStore((s) => s.app);
  const proj = useStore((s) => s.proj);
  const tab = useStore((s) => s.settingsTab);
  const setTab = (t: SettingsTab) => useStore.setState({ settingsTab: t });
  const close = () => useStore.getState().setDialog(null);
  const cur = tab === 'project' && !proj ? 'ai' : tab;
  return (
    <Modal title="Cài đặt" onClose={close} wide help={{ ai: 'ai', dict: 'tu-dien-goc', project: undefined, storage: 'sao-luu' }[cur]}>
      <div className="tabs">
        <button className={cur === 'ai' ? 'on' : ''} onClick={() => setTab('ai')}>Kết nối AI</button>
        <button className={cur === 'dict' ? 'on' : ''} onClick={() => setTab('dict')}>Từ điển</button>
        {proj && <button className={cur === 'project' ? 'on' : ''} onClick={() => setTab('project')}>Truyện này</button>}
        <button className={cur === 'storage' ? 'on' : ''} onClick={() => setTab('storage')}>Lưu trữ</button>
      </div>
      {cur === 'ai' && <AiTab />}
      {cur === 'dict' && app && <DictTab />}
      {cur === 'project' && proj && <ProjectTab key={proj.dir} />}
      {cur === 'storage' && app && <StorageTab />}
    </Modal>
  );
}
