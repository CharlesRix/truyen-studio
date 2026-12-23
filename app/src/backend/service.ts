// Dịch vụ trung tâm của app: mọi thao tác trên truyện, từ điển, AI, nhập/xuất.
// Không phụ thuộc Node hay DOM — chạy trong Web Worker (bản web/exe) và trong test.
import { CharIndex } from '../core/dialogue/attribute';
import { buildLayer, DictSet, firstMeaning } from '../core/dict/dictset';
import { lintChapter, nameCandidates, type LintOptions } from '../core/edit/lint';
import { findInChapter, replaceProposals, type ReplaceSpec } from '../core/edit/replace';
import { hanviet, layout, piecesToText, tokenize, tokenizeHanViet, translate, type Tok } from '../core/engine/translate';
import { POS_LABEL, type Sense } from '../core/lang/entry';
import { lookupEn, nameCandidatesEn } from '../core/lang/en';
import { headKo, lookupKo, nameCandidatesKo, readingKo, romanize } from '../core/lang/ko';
import { detectLang, hasForeign, hasHangul, LANGS, layersFor, rawIncludes, type Lang } from '../core/lang/lang';
import { layerGroups } from '../core/project/groups';
import { addressProposals, analyzeChapter, applyEdits, thirdPersonProposals } from '../core/pronoun/proposals';
import {
  defaultColumns,
  FIELDS,
  guessColumns,
  guessKind,
  KIND_LABEL,
  looksLikeHeader,
  mergeAddress,
  mergeChars,
  mergeNotes,
  mergePairs,
  parseCsv,
  rowsToAddress,
  rowsToChars,
  rowsToNotes,
  rowsToPairs,
  type MergeMode,
  type MergeStat,
  type Table,
  type TableKind,
} from '../core/tables/tables';
import { decodeText } from '../core/import/decode';
import { escapeRegExp, hasHan } from '../core/text';
import type { AppSettings, Chapter, GlossaryEntry, Issue, LayerDef, Proposal, Segment } from '../core/types';
import { AI_PRESETS, aiAnalyzeChapter, aiLookup, chat, listModels } from './ai';
import { buildDictSet, langsOf, ROLE_LABEL, roleOf, usedBy } from './dicts';
import { baseName, expandZips, extOf, isDocName, readDocument, type Src } from './docs';
import {
  addCharSheets,
  addNameSheets,
  addNoteSheet,
  bookBytes,
  exportProject,
  loadExcel,
  MIME,
  noteCell,
  NOTE_COLUMNS,
  notesCsv,
  notesMarkdown,
  packProject,
  safeName,
  toCsv,
  unpackProject,
  writeProjectFiles,
  type ExportFile,
  type ExportOptions,
} from './export';
import { copyLayer, importLayerFiles, importLayerText, importRaw } from './importer';
import { DEFAULT_LAYERS, ProjectStore } from './store';
import { newId, type Host } from './vault';

interface Conv {
  vp: Tok[];
  hv: Tok[];
}

/** File do giao diện gửi sang: tên (kèm thư mục nếu có) và dữ liệu (File/Blob hoặc mảng byte). */
export interface FileLike {
  name: string;
  data: Blob | Uint8Array | ArrayBuffer;
}

export interface ProgressInfo {
  label: string;
  done: number;
  total: number;
}

const DEFAULT_SETTINGS: AppSettings = {
  ai: { baseUrl: '', apiKey: '', model: '', modelAnalyze: '', temperature: 0.2 },
  dictOff: [],
};

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function toSrc(f: FileLike): Src {
  return {
    name: f.name,
    bytes: async () => {
      const d = f.data;
      if (d instanceof Uint8Array) return d;
      if (d instanceof ArrayBuffer) return new Uint8Array(d);
      return new Uint8Array(await (d as Blob).arrayBuffer());
    },
  };
}

interface LookupEntry {
  dict: string;
  key: string;
  value: string;
}

type Ctx = { params: Record<string, string>; query: Record<string, string>; body: any };
type Handler = (ctx: Ctx) => Promise<unknown> | unknown;

interface ParsedTables {
  token: string;
  tables: Array<Table & { notes?: GlossaryEntry[] }>;
}

export class Service {
  private settings: AppSettings = structuredClone(DEFAULT_SETTINGS);
  /** Mỗi ngôn ngữ một bộ từ điển; tiếng Trung nạp khi mở app, Anh/Hàn chỉ nạp khi cần. */
  private sets: Partial<Record<Lang, DictSet>> = {};
  private loading: Partial<Record<Lang, Promise<void>>> = {};
  /** Ngôn ngữ của truyện đang mở. */
  private lang: Lang = 'zh';
  private dictReady = false;
  private dictErrors: Partial<Record<Lang, string>> = {};
  private dictFiles: Array<{ name: string; role: string; size: number; user: boolean; off: boolean; langs: Lang[]; loaded: boolean }> = [];
  private store: ProjectStore | null = null;
  private notebook: GlossaryEntry[] = [];
  private convCache = new Map<number, Conv[]>();
  private routes: Array<{ method: string; re: RegExp; keys: string[]; fn: Handler }> = [];
  private parsed: ParsedTables | null = null;
  private lastTouch = 0;
  private bootPromise: Promise<void> | null = null;
  private initPromise: Promise<void> | null = null;

  constructor(
    private host: Host,
    private emit: (p: ProgressInfo) => void = () => {},
  ) {
    this.defineRoutes();
  }

  // ---------- Khởi động ----------

  /** Đọc cài đặt và sổ tay chung (nhanh). */
  private init(): Promise<void> {
    return (this.initPromise ??= (async () => {
      try {
        const s = JSON.parse((await this.host.getGlobal('settings.json')) ?? '{}');
        this.settings = { ...this.settings, ...s, ai: { ...this.settings.ai, ...(s.ai ?? {}) } };
      } catch {}
      try {
        this.notebook = JSON.parse((await this.host.getGlobal('notebook.json')) ?? '[]');
      } catch {}
    })());
  }

  /** Nạp từ điển (vài giây với bộ VietPhrase đầy đủ). */
  boot(): Promise<void> {
    return (this.bootPromise ??= this.init().then(() => this.loadDicts()));
  }

  private saveSettings() {
    return this.host.setGlobal('settings.json', JSON.stringify(this.settings));
  }
  private saveNotebook() {
    return this.host.setGlobal('notebook.json', JSON.stringify(this.notebook));
  }

  private progress = (label: string, done: number, total: number) => this.emit({ label, done, total });
  private finish() {
    this.emit({ label: '', done: 0, total: 0 });
  }

  private get dict(): DictSet {
    return (this.sets[this.lang] ??= buildDictSet([], this.lang));
  }

  /** Nạp lại toàn bộ (khi thêm, gỡ, bật, tắt file): tiếng Trung và ngôn ngữ của truyện đang mở. */
  private async loadDicts() {
    this.dictReady = false;
    this.sets = {};
    this.loading = {};
    for (const l of new Set<Lang>(['zh', this.lang])) await this.ensureLang(l);
    this.applyProjectLayers();
    this.dictReady = true;
    this.finish();
  }

  /** Nạp bộ từ điển của một ngôn ngữ nếu chưa có. */
  private ensureLang(lang: Lang): Promise<void> {
    return (this.loading[lang] ??= this.loadLang(lang));
  }

  private async loadLang(lang: Lang) {
    try {
      const user: Array<{ name: string; text: string }> = [];
      for (const key of await this.host.listGlobal('dict/')) user.push({ name: key.slice(5), text: (await this.host.getGlobal(key)) ?? '' });
      const base = await this.host.baseDicts(this.progress, (name) => usedBy(name, lang));
      const off = new Set(this.settings.dictOff);
      const was = new Set(this.dictFiles.filter((f) => f.loaded && !f.user && f.langs.some((l) => this.sets[l])).map((f) => f.name));
      this.dictFiles = [
        ...user.map((f) => ({ name: f.name, role: roleOf(f.name) ?? '', size: f.text.length, user: true, off: false, langs: langsOf(f.name), loaded: true })),
        ...base.map((f) => ({ name: f.name, role: roleOf(f.name) ?? '', size: f.size ?? f.text.length, user: false, off: off.has(f.name), langs: langsOf(f.name), loaded: !f.skipped || was.has(f.name) })),
      ];
      // Từ điển người dùng nạp thêm đứng trước nên thắng bộ gốc khi trùng khoá.
      const set = (this.sets[lang] = buildDictSet([...user, ...base.filter((f) => !f.skipped && !off.has(f.name))], lang));
      const file = { zh: 'VietPhrase.txt', en: 'EnViet.txt', ko: 'KoViet.txt' }[lang];
      this.dictErrors[lang] = set.vp.map.size ? '' : `Chưa có ${lang === 'zh' ? 'từ điển VietPhrase' : ROLE_LABEL[lang]} — mở Cài đặt → Từ điển để nạp file ${file}.`;
    } catch (e) {
      delete this.loading[lang];
      this.dictErrors[lang] = 'Không nạp được từ điển: ' + String((e as Error).message ?? e);
    }
  }

  /** Đổi bộ từ điển theo ngôn ngữ của truyện đang mở (không mở truyện nào = tiếng Trung). */
  private async syncLang() {
    this.lang = this.store?.project.settings.lang ?? 'zh';
    await this.ensureLang(this.lang);
    this.applyProjectLayers();
    this.finish();
  }

  /** Dựng lại lớp từ điển riêng: Names/VietPhrase của truyện + các mục sổ tay đánh dấu "dùng khi dịch". */
  private applyProjectLayers() {
    const names = new Map(this.store?.names ?? []);
    const vp = new Map(this.store?.vp ?? []);
    for (const g of [...(this.store?.glossary ?? []), ...this.notebook]) {
      if (!g.use || !g.source || !g.retained) continue;
      const m = g.use === 'name' ? names : vp;
      if (!m.has(g.source)) m.set(g.source, g.retained);
    }
    // Bộ từ điển của ngôn ngữ khác không mang theo tên riêng của truyện này.
    for (const l of LANGS) if (l !== this.lang && this.sets[l]) this.sets[l].projNames = this.sets[l].projVp = buildLayer('', new Map());
    this.dict.projNames = buildLayer('Names (truyện)', names);
    this.dict.projVp = buildLayer(this.lang === 'zh' ? 'VietPhrase (truyện)' : 'Cụm riêng (truyện)', this.lang === 'en' ? new Map([...vp].map(([k, v]) => [k.toLowerCase(), v])) : vp);
    this.convCache.clear();
  }

  // ---------- Tiện ích ----------

  private need(): ProjectStore {
    if (!this.store) throw new HttpError(400, 'Chưa mở truyện nào.');
    return this.store;
  }

  private async touch(force = true) {
    const s = this.store;
    if (!s) return;
    if (!force && Date.now() - this.lastTouch < 60_000) return;
    this.lastTouch = Date.now();
    await this.host.putProject({ id: s.id, name: s.project.name, chapters: s.project.chapters.length, updated: Date.now() });
  }

  private async openProject(id: string) {
    this.store = await ProjectStore.open(id, this.host.vault(id));
    await this.syncLang();
    await this.touch();
  }

  private engineOpt() {
    return this.store?.project.settings.engine;
  }

  private conv(ch: Chapter): Conv[] {
    let c = this.convCache.get(ch.id);
    if (!c || c.length !== ch.segs.length) {
      c = ch.segs.map((s) => ({ vp: tokenize(s.raw, this.dict, this.engineOpt()), hv: tokenizeHanViet(s.raw, this.dict) }));
      this.convCache.set(ch.id, c);
      if (this.convCache.size > 12) this.convCache.delete(this.convCache.keys().next().value!);
    }
    return c;
  }

  /** Âm Hán Việt (tiếng Hàn: âm Hán Việt của từ gốc Hán hoặc phiên âm Latin). */
  private reading(text: string): string {
    if (this.lang === 'ko' && hasHangul(text)) return text.split(/\s+/).filter(Boolean).slice(0, 12).map((w) => readingKo(this.dict, w)).join(' ');
    return hasHan(text) ? this.dict.hanvietOf(text) : '';
  }

  private layerKind(id: string): LayerDef['kind'] {
    return this.store?.project.layers.find((l) => l.id === id)?.kind ?? 'text';
  }

  private getText = (_ch: Chapter, seg: Segment, layer: string): string => {
    switch (this.layerKind(layer)) {
      case 'raw':
        return seg.raw;
      case 'hv':
        return hanviet(seg.raw, this.dict);
      case 'vp':
        return translate(seg.raw, this.dict, this.engineOpt());
      case 'vpall':
        return piecesToText(layout(tokenize(seg.raw, this.dict, this.engineOpt()), seg.raw, 'all'));
      default:
        return seg.t[layer] ?? '';
    }
  };

  private chapterIds(list?: number[] | null): number[] {
    const all = this.need().project.chapters.map((c) => c.id);
    if (!list || !list.length) return all;
    const set = new Set(all);
    return list.filter((id) => set.has(id));
  }

  private payload() {
    const s = this.need();
    return {
      dir: s.id,
      project: s.project,
      chars: s.chars,
      address: s.address,
      glossary: s.glossary,
      notebook: this.notebook,
      history: s.history,
      names: [...s.names.entries()],
      vp: [...s.vp.entries()],
    };
  }

  private lintOptions(s: ProjectStore): LintOptions {
    const names: LintOptions['names'] = [];
    const seen = new Set<string>();
    for (const c of s.chars)
      for (const z of c.zh) {
        if (seen.has(z)) continue;
        seen.add(z);
        const own = s.names.get(z);
        names.push([z, own ? firstMeaning(own) : c.vi, [c.vi, ...c.viAlt, c.third].filter(Boolean)]);
      }
    for (const [k, v] of s.names) if (!seen.has(k)) names.push([k, firstMeaning(v)]);
    return { names, quoteStyle: s.project.settings.quoteStyle, ellipsis: s.project.settings.ellipsis };
  }

  private glossaryHits(q: string) {
    const low = q.toLowerCase();
    const hit = (g: GlossaryEntry) => !!g.source && (low.includes(g.source.toLowerCase()) || g.source.toLowerCase().includes(low));
    return [
      ...(this.store?.glossary.filter(hit) ?? []).map((g) => ({ ...g, scope: 'project' as const })),
      ...this.notebook.filter(hit).map((g) => ({ ...g, scope: 'global' as const })),
    ].slice(0, 12);
  }

  /** Tra từ điển Anh/Hàn: đưa về nguyên dạng, mỗi từ loại một mục. `key` là cụm nên lưu khi thêm tên/cụm riêng. */
  private lookupForeign(lang: 'en' | 'ko', q: string, dict: DictSet) {
    const entries: LookupEntry[] = [];
    for (const l of [dict.projNames, dict.projVp])
      for (const [k, v] of l.map) {
        const key = lang === 'en' ? k.toLowerCase() : k;
        if (key === (lang === 'en' ? q.toLowerCase() : q) || (key.length > 1 && (lang === 'en' ? rawIncludes(q.toLowerCase(), key) : q.includes(key)))) entries.push({ dict: l.name, key: k, value: v });
        if (entries.length >= 20) break;
      }
    const found: Array<{ key: string; senses: Sense[] }> = lang === 'en' ? lookupEn(dict, q) : lookupKo(dict, q);
    for (const { key, senses } of found) {
      const reading = new Map<string, string>();
      for (const s of senses) {
        const hanja = s.hanja.replace(/[가-힣\s]/g, '');
        if (hanja && !reading.has(hanja)) reading.set(hanja, dict.hanvietOf(hanja));
        const label = [POS_LABEL[s.pos] || ROLE_LABEL[lang], s.hanja && `${s.hanja}${hanja ? ` ${reading.get(hanja)}` : ''}`].filter(Boolean).join(' · ');
        entries.push({ dict: label, key, value: s.vi.join('/') });
      }
    }
    const key = entries.find((e) => e.dict === dict.projNames.name && q.includes(e.key))?.key ?? (lang === 'ko' && !/\s/.test(q) ? headKo(dict, q) : q);
    const hv = lang === 'ko' ? q.split(/\s+/).filter(Boolean).slice(0, 12).map((w) => readingKo(dict, w)).join(' ') : '';
    return { hv, key, entries };
  }

  private async state() {
    const usage = (await this.host.usage?.().catch(() => undefined)) ?? null;
    return {
      dictReady: this.dictReady,
      dictError: this.dictErrors[this.lang] ?? '',
      lang: this.lang,
      dict: this.dict.stats(),
      dictFiles: this.dictFiles.map((f) => ({ ...f, label: (ROLE_LABEL as Record<string, string>)[f.role] ?? 'không dùng' })),
      open: !!this.store,
      openId: this.store?.id ?? null,
      projects: await this.host.projects(),
      ai: { ...this.settings.ai, apiKey: this.settings.ai.apiKey ? '••••' : '' },
      presets: AI_PRESETS,
      storage: usage,
    };
  }

  // ---------- Định tuyến ----------

  private on(method: string, pattern: string, fn: Handler) {
    const keys: string[] = [];
    const re = new RegExp('^' + pattern.replace(/:[a-z]+/g, (m) => (keys.push(m.slice(1)), '([^/]+)')) + '$');
    this.routes.push({ method, re, keys, fn });
  }

  async handle(method: string, url: string, body?: unknown): Promise<any> {
    const [path, qs = ''] = url.split('?');
    for (const r of this.routes) {
      if (r.method !== method) continue;
      const m = r.re.exec(path);
      if (!m) continue;
      const params: Record<string, string> = {};
      r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      const query: Record<string, string> = {};
      for (const [k, v] of new URLSearchParams(qs)) query[k] = v;
      await this.init();
      // Trạng thái trả về ngay để giao diện hiện "đang nạp từ điển"; việc khác chờ từ điển xong.
      const booting = this.boot();
      if (path !== '/api/state') await booting;
      try {
        return await r.fn({ params, query, body: body ?? {} });
      } finally {
        if (method !== 'GET') this.finish();
      }
    }
    throw new HttpError(404, 'Không có chức năng này: ' + path);
  }

  private defineRoutes() {
    const on = this.on.bind(this);

    // ----- Trạng thái chung, cài đặt, từ điển -----
    on('GET', '/api/state', () => this.state());
    on('PUT', '/api/settings', async ({ body }) => {
      const b = body as { ai?: Partial<AppSettings['ai']> };
      if (b.ai) {
        const next = { ...this.settings.ai, ...b.ai };
        if (b.ai.apiKey === '••••') next.apiKey = this.settings.ai.apiKey;
        this.settings.ai = next;
      }
      await this.saveSettings();
      return { ok: true };
    });
    on('POST', '/api/dict/reload', async () => {
      await this.loadDicts();
      return this.state();
    });
    on('POST', '/api/dict/add', async ({ body }) => {
      const files = await expandZips((body.files as FileLike[]).map(toSrc));
      const added: string[] = [];
      const skipped: string[] = [];
      for (const f of files) {
        const name = baseName(f.name);
        if (!roleOf(name)) {
          skipped.push(name);
          continue;
        }
        await this.host.setGlobal('dict/' + name, decodeText(await f.bytes()).text);
        added.push(name);
      }
      if (added.length) await this.loadDicts();
      return { added, skipped, state: await this.state() };
    });
    on('POST', '/api/dict/remove', async ({ body }) => {
      await this.host.setGlobal('dict/' + String(body.name), undefined);
      await this.loadDicts();
      return this.state();
    });
    on('POST', '/api/dict/toggle', async ({ body }) => {
      const name = String(body.name);
      const off = new Set(this.settings.dictOff);
      if (body.off) off.add(name);
      else off.delete(name);
      this.settings.dictOff = [...off];
      await this.saveSettings();
      await this.loadDicts();
      return this.state();
    });
    on('POST', '/api/storage/persist', async () => ({ persisted: (await this.host.persist?.()) ?? false, state: await this.state() }));

    // ----- Thư viện truyện -----
    on('POST', '/api/project/open', async ({ body }) => {
      await this.openProject(String(body.id ?? body.dir));
      return this.payload();
    });
    on('POST', '/api/project/create', async ({ body }) => {
      const id = newId('p');
      const name = String(body.name ?? '').trim() || 'Truyện mới';
      await ProjectStore.create(id, this.host.vault(id), name, DEFAULT_LAYERS);
      await this.openProject(id);
      return this.payload();
    });
    on('POST', '/api/project/import', async ({ body }) => {
      const files = (body.files as FileLike[]).map(toSrc);
      if (!files.length) throw new HttpError(400, 'Chưa chọn file nào.');
      const id = newId('p');
      const vault = this.host.vault(id);
      try {
        const pkg = files.length === 1 && /\.(qtpkg|zip)$/i.test(files[0].name);
        if (pkg) await unpackProject(await files[0].bytes(), vault, this.progress);
        else
          await writeProjectFiles(
            files.map((f) => [f.name, async () => new TextDecoder().decode(await f.bytes())]),
            vault,
            this.progress,
          );
        await this.openProject(id);
      } catch (e) {
        await this.host.dropProject(id);
        throw e;
      }
      return this.payload();
    });
    on('POST', '/api/project/close', async () => {
      this.store = null;
      await this.syncLang();
      return { ok: true };
    });
    on('POST', '/api/project/delete', async ({ body }) => {
      const id = String(body.id);
      if (this.store?.id === id) {
        this.store = null;
        await this.syncLang();
      }
      await this.host.dropProject(id);
      return this.state();
    });
    on('POST', '/api/project/pack', async ({ body }) => {
      const id = String(body.id);
      const info = (await this.host.projects()).find((p) => p.id === id);
      if (!info) throw new HttpError(404, 'Không có truyện này.');
      const file: ExportFile = { name: safeName(info.name) + '.qtpkg', mime: MIME.qtpkg, data: await packProject(this.host.vault(id), this.progress) };
      return { file };
    });
    on('GET', '/api/project', () => this.payload());
    on('PUT', '/api/project/settings', async ({ body }) => {
      const s = this.need();
      const b = body as { settings?: Partial<typeof s.project.settings>; name?: string; layers?: LayerDef[] };
      if (b.settings) s.project.settings = { ...s.project.settings, ...b.settings };
      if (b.name) s.project.name = b.name;
      if (b.layers) s.project.layers = b.layers;
      if (b.settings?.lang) {
        if (!LANGS.includes(b.settings.lang)) throw new HttpError(400, 'Ngôn ngữ này chưa được hỗ trợ.');
        s.project.layers = layersFor(b.settings.lang, s.project.layers);
        await this.syncLang();
      }
      await s.saveProject();
      await this.touch();
      this.convCache.clear();
      return { project: s.project };
    });
    on('PUT', '/api/chars', async ({ body }) => {
      const s = this.need();
      s.chars = body.chars;
      await s.saveChars();
      return { ok: true };
    });
    on('PUT', '/api/address', async ({ body }) => {
      const s = this.need();
      s.address = body.address;
      await s.saveAddress();
      return { ok: true };
    });
    on('PUT', '/api/glossary', async ({ body }) => {
      const s = this.need();
      s.glossary = body.glossary;
      await s.saveGlossary();
      this.applyProjectLayers();
      return { ok: true };
    });
    on('GET', '/api/issues', () => ({ issues: this.need().issues }));
    on('PUT', '/api/issues', async ({ body }) => {
      const s = this.need();
      s.issues = body.issues as Issue[];
      await s.saveIssues();
      return { ok: true };
    });

    // ----- Chương -----
    on('GET', '/api/chapter/:id', async ({ params }) => {
      const s = this.need();
      const ch = await s.loadChapter(Number(params.id));
      const an = analyzeChapter(ch, new CharIndex(s.chars));
      return { chapter: ch, conv: this.conv(ch), attrs: an.paras.map((p) => p.attrs) };
    });
    on('PUT', '/api/chapter/:id/seg/:i', async ({ params, body }) => {
      const s = this.need();
      const ch = await s.loadChapter(Number(params.id));
      const seg = ch.segs[Number(params.i)];
      if (!seg) throw new HttpError(404, 'Không có đoạn này.');
      const b = body as { layer?: string; text?: string; st?: 0 | 1 | 2; note?: string; bm?: boolean; q?: any };
      if (b.layer !== undefined && b.text !== undefined) {
        if (this.layerKind(b.layer) !== 'text') throw new HttpError(400, 'Lớp này không sửa được.');
        seg.t[b.layer] = b.text;
        if ((seg.st ?? 0) === 0 && b.layer === s.project.settings.targetLayer) seg.st = 1;
      }
      if (b.st !== undefined) seg.st = b.st;
      if (b.note !== undefined) {
        if (b.note) seg.note = b.note;
        else delete seg.note;
      }
      if (b.bm !== undefined) {
        if (b.bm) seg.bm = 1;
        else delete seg.bm;
      }
      if (b.q !== undefined) seg.an = { ...(seg.an ?? {}), q: b.q };
      await s.saveChapter(ch);
      await this.touch(false);
      return { seg, meta: s.project.chapters.find((c) => c.id === ch.id) };
    });
    on('PUT', '/api/chapter/:id/title', async ({ params, body }) => {
      const s = this.need();
      const ch = await s.loadChapter(Number(params.id));
      ch.title = String(body.title ?? '').trim() || ch.title;
      await s.saveChapter(ch);
      return { project: s.project };
    });
    on('POST', '/api/chapters/delete', async ({ body }) => {
      const s = this.need();
      const ids = this.chapterIds(body.ids as number[]);
      if (!(body.ids as number[])?.length) throw new HttpError(400, 'Chưa chọn chương nào.');
      await s.deleteChapters(ids);
      for (const id of ids) this.convCache.delete(id);
      await this.touch();
      return { project: s.project, deleted: ids.length };
    });
    /** Sửa căn đoạn: gộp đoạn i vào đoạn trước, hoặc tách phần sau dấu xuống dòng cuối sang đoạn kế. */
    on('POST', '/api/chapter/:id/align', async ({ params, body }) => {
      const s = this.need();
      const ch = await s.loadChapter(Number(params.id));
      const { seg: i, layer, op } = body as { seg: number; layer: string; op: 'merge' | 'split' | 'realign' };
      if (this.layerKind(layer) !== 'text') throw new HttpError(400, 'Lớp này không sửa được.');
      await s.snapshot(`Căn đoạn chương ${ch.id}`, [ch.id], 1);
      if (op === 'realign') {
        const paras = layerGroups(ch, layer).flatMap((g) => (g.text ? g.text.split('\n') : []));
        await importLayerText(s, ch.id, layer, paras.join('\n'), false);
      } else if (op === 'merge') {
        if (i <= 0 || !ch.segs[i]) throw new HttpError(400, 'Không gộp được đoạn đầu tiên.');
        let head = i - 1;
        while (head > 0 && ch.segs[head].mg?.[layer]) head--;
        const text = ch.segs[i].t[layer] ?? '';
        if (text) ch.segs[head].t[layer] = (ch.segs[head].t[layer] ? ch.segs[head].t[layer] + ' ' : '') + text;
        delete ch.segs[i].t[layer];
        (ch.segs[i].mg ??= {})[layer] = 1;
      } else {
        const next = ch.segs[i + 1];
        if (!next?.mg?.[layer]) throw new HttpError(400, 'Đoạn kế tiếp không ở trạng thái gộp.');
        const text = ch.segs[i].t[layer] ?? '';
        const cut = text.lastIndexOf('\n');
        delete next.mg[layer];
        if (!Object.keys(next.mg).length) delete next.mg;
        if (cut >= 0) {
          ch.segs[i].t[layer] = text.slice(0, cut);
          next.t[layer] = text.slice(cut + 1);
        } else next.t[layer] = '';
      }
      await s.saveChapter(ch);
      return { chapter: ch, history: s.history };
    });

    // ----- Dịch nhanh và tra cứu -----
    on('POST', '/api/translate', async ({ body }) => {
      const text = String(body.text ?? '');
      const lang: Lang = LANGS.includes(body.lang) ? body.lang : (detectLang(text) ?? this.lang);
      await this.ensureLang(lang);
      const dict = this.sets[lang] ?? this.dict;
      return { lang, error: this.dictErrors[lang] ?? '', paras: text.split(/\r?\n/).map((p) => ({ raw: p, vp: tokenize(p, dict, this.engineOpt()), hv: tokenizeHanViet(p, dict) })) };
    });
    on('GET', '/api/lookup', async ({ query }) => {
      // Chữ Hàn, chữ Hán tự cho biết ngôn ngữ; chữ Latin thì theo truyện đang mở hoặc khung đang hỏi.
      const text = String(query.q ?? '').trim();
      const asked = LANGS.includes(query.lang as Lang) ? (query.lang as Lang) : this.lang;
      const lang: Lang = hasHangul(text) ? 'ko' : hasHan(text) ? 'zh' : asked;
      if (lang !== this.lang) await this.ensureLang(lang);
      const dict = this.sets[lang] ?? this.dict;
      const q = text.slice(0, lang === 'zh' ? 40 : 90);
      const entries: LookupEntry[] = [];
      if (!q) return { q, lang, hv: '', key: '', entries, glossary: [] };
      if (lang !== 'zh') return { q, lang, ...this.lookupForeign(lang, q, dict), glossary: this.glossaryHits(q) };
      const layers = [dict.projNames, dict.projVp, dict.names, dict.vp, dict.pronouns];
      const seen = new Set<string>();
      for (let len = q.length; len >= 1; len--) {
        const key = q.slice(0, len);
        for (const l of layers) {
          const v = l.map.get(key);
          if (v !== undefined && !seen.has(l.name + key)) {
            seen.add(l.name + key);
            entries.push({ dict: l.name, key, value: v });
          }
        }
        for (const ex of dict.extras) {
          const v = ex.map.get(key);
          if (v !== undefined) entries.push({ dict: ex.name, key, value: v });
        }
        if (len === 1) {
          const hv = dict.hv.get(key);
          if (hv) entries.push({ dict: 'Phiên âm', key, value: hv });
        }
      }
      return { q, lang, key: q, hv: dict.hanvietOf(q), entries, glossary: this.glossaryHits(q) };
    });
    on('POST', '/api/dict', async ({ body }) => {
      const s = this.need();
      const { dict: which, key, value } = body as { dict: 'names' | 'vp'; key: string; value: string };
      const k = String(key ?? '').trim();
      if (!k) throw new HttpError(400, 'Thiếu khoá.');
      const map = which === 'names' ? s.names : s.vp;
      if (value === '' || value === undefined || value === null) map.delete(k);
      else map.set(k, String(value).trim());
      await s.saveDict();
      this.applyProjectLayers();
      return { names: [...s.names.entries()], vp: [...s.vp.entries()] };
    });
    on('GET', '/api/names/candidates', async () => {
      const s = this.need();
      const dict = this.dict;
      const paras: string[] = [];
      let done = 0;
      for (const c of s.project.chapters) {
        this.progress('Đang quét tên riêng', done++, s.project.chapters.length);
        for (const seg of (await s.loadChapter(c.id)).segs) paras.push(seg.raw);
      }
      this.finish();
      if (this.lang !== 'zh') {
        const had = (z: string) => s.names.has(z) || s.chars.some((c) => c.zh.includes(z));
        const list = this.lang === 'en' ? nameCandidatesEn(paras, had) : nameCandidatesKo(paras, dict, had);
        return { candidates: list.map((c) => ({ ...c, hv: this.lang === 'ko' ? romanize(c.zh, true) : '' })) };
      }
      const known = (z: string) => s.names.has(z) || dict.names.map.has(z) || dict.vp.map.has(z) || s.chars.some((c) => c.zh.includes(z));
      return { candidates: nameCandidates(paras, known).map((c) => ({ ...c, hv: dict.hanvietOf(c.zh) })) };
    });

    // ----- Đề xuất, áp dụng, hoàn tác -----
    on('POST', '/api/proposals', async ({ body }) => {
      const s = this.need();
      const b = body as { type: 'address' | 'third' | 'replace' | 'fix'; chapters?: number[]; layer?: string; spec?: ReplaceSpec; minConf?: number };
      const layer = b.layer || s.project.settings.targetLayer;
      if (this.layerKind(layer) !== 'text') throw new HttpError(400, 'Hãy chọn một lớp văn bản.');
      const idx = new CharIndex(s.chars);
      const out: Array<Proposal & { raw: string }> = [];
      const lintOpt = this.lintOptions(s);
      const ids = this.chapterIds(b.chapters);
      let done = 0;
      for (const id of ids) {
        if (ids.length > 20) this.progress('Đang tìm đề xuất', done++, ids.length);
        const ch = await s.loadChapter(id);
        let list: Proposal[] = [];
        if (b.type === 'address') list = addressProposals(ch, layer, s.chars, s.address, analyzeChapter(ch, idx));
        else if (b.type === 'third') list = thirdPersonProposals(ch, layer, s.chars, s.project.settings.thirdPool, analyzeChapter(ch, idx));
        else if (b.type === 'replace' && b.spec) list = replaceProposals(ch, layer, b.spec, b.spec.speaker || b.spec.listener ? analyzeChapter(ch, idx) : undefined);
        else if (b.type === 'fix') list = lintChapter(ch, layer, lintOpt).fixes;
        const groups = new Map(layerGroups(ch, layer).map((g) => [g.i, g.raw]));
        for (const p of list) if (p.conf >= (b.minConf ?? 0)) out.push({ ...p, raw: groups.get(p.seg) ?? ch.segs[p.seg].raw });
        if (out.length > 20000) break;
      }
      return { proposals: out, truncated: out.length > 20000 };
    });
    on('POST', '/api/apply', async ({ body }) => {
      const s = this.need();
      const { proposals, label } = body as { proposals: Proposal[]; label?: string };
      const byCh = new Map<number, Proposal[]>();
      for (const p of proposals) (byCh.get(p.ch) ?? byCh.set(p.ch, []).get(p.ch)!).push(p);
      const ids = [...byCh.keys()];
      if (!ids.length) return { applied: 0, failed: 0, history: s.history, chapters: [] };
      await s.snapshot(label || `Áp dụng ${proposals.length} đề xuất`, ids, proposals.length);
      let applied = 0;
      let failed = 0;
      let done = 0;
      for (const [id, list] of byCh) {
        if (ids.length > 20) this.progress('Đang áp dụng', done++, ids.length);
        const ch = await s.loadChapter(id);
        // Nhiều đề xuất trên cùng một đoạn: áp lần lượt, bỏ các sửa đổi chồng lấn.
        const bySeg = new Map<string, Proposal[]>();
        for (const p of list) (bySeg.get(p.seg + '|' + p.layer) ?? bySeg.set(p.seg + '|' + p.layer, []).get(p.seg + '|' + p.layer)!).push(p);
        for (const group of bySeg.values()) {
          const seg = ch.segs[group[0].seg];
          const layer = group[0].layer;
          const cur = seg?.t[layer];
          if (cur === undefined) {
            failed += group.length;
            continue;
          }
          const fresh = group.filter((p) => p.before === cur);
          failed += group.length - fresh.length;
          const edits = fresh.flatMap((p) => p.edits).sort((a, b) => a.s - b.s);
          const clean = edits.filter((e, k) => k === 0 || e.s >= edits[k - 1].e);
          const next = applyEdits(cur, clean);
          if (next === null) {
            failed += fresh.length;
            continue;
          }
          seg.t[layer] = next;
          if ((seg.st ?? 0) === 0) seg.st = 1;
          applied += fresh.length;
        }
        await s.saveChapter(ch, false);
      }
      await s.saveProject();
      await this.touch();
      return { applied, failed, history: s.history, chapters: ids };
    });
    on('POST', '/api/skip', async ({ body }) => {
      const s = this.need();
      const { items } = body as { items: Array<{ ch: number; seg: number; key: string }> };
      const byCh = new Map<number, typeof items>();
      for (const it of items) (byCh.get(it.ch) ?? byCh.set(it.ch, []).get(it.ch)!).push(it);
      for (const [id, list] of byCh) {
        const ch = await s.loadChapter(id);
        for (const it of list) {
          const seg = ch.segs[it.seg];
          if (seg && !seg.skip?.includes(it.key)) (seg.skip ??= []).push(it.key);
        }
        await s.saveChapter(ch, false);
      }
      return { ok: true };
    });
    on('POST', '/api/undo', async ({ body }) => {
      const s = this.need();
      const entry = await s.undo(body?.id);
      if (!entry) throw new HttpError(400, 'Không có gì để hoàn tác.');
      return { entry, history: s.history, project: s.project };
    });

    // ----- Soát lỗi, tìm kiếm -----
    on('POST', '/api/lint', async ({ body }) => {
      const s = this.need();
      const b = body as { chapters?: number[]; layer?: string; checks?: LintOptions['checks'] };
      const layer = b.layer || s.project.settings.targetLayer;
      const optLint = { ...this.lintOptions(s), checks: b.checks };
      const issues: Issue[] = [];
      const ids = this.chapterIds(b.chapters);
      let done = 0;
      for (const id of ids) {
        if (ids.length > 20) this.progress('Đang soát lỗi', done++, ids.length);
        issues.push(...lintChapter(await s.loadChapter(id), layer, optLint).issues);
        if (issues.length > 30000) break;
      }
      return { issues };
    });
    on('POST', '/api/search', async ({ body }) => {
      const s = this.need();
      const b = body as { spec: ReplaceSpec; layers: string[]; chapters?: number[] };
      const hits: Array<{ ch: number; seg: number; layer: string; s: number; e: number; snippet: string; off: number }> = [];
      const ids = this.chapterIds(b.chapters);
      let done = 0;
      outer: for (const id of ids) {
        if (ids.length > 20) this.progress('Đang tìm', done++, ids.length);
        const ch = await s.loadChapter(id);
        for (const layer of b.layers) {
          if (this.layerKind(layer) !== 'text' && layer !== 'raw') continue;
          for (const h of findInChapter(ch, layer, b.spec, 200)) {
            const from = Math.max(0, h.s - 40);
            hits.push({ ch: h.ch, seg: h.seg, layer, s: h.s, e: h.e, snippet: h.text.slice(from, h.e + 60), off: h.s - from });
            if (hits.length >= 1500) break outer;
          }
        }
      }
      return { hits, truncated: hits.length >= 1500 };
    });

    // ----- Nhập -----
    on('POST', '/api/import/raw', async ({ body }) => {
      const s = this.need();
      const srcs = await expandZips((body.files as FileLike[]).map(toSrc));
      const res = await importRaw(s, srcs, body.mode ?? 'auto', this.progress, LANGS.includes(body.lang) ? body.lang : undefined);
      await this.syncLang();
      await this.touch();
      return { ...res, project: s.project };
    });
    on('POST', '/api/import/layer', async ({ body }) => {
      const s = this.need();
      const { layer, chapter } = body as { layer: string; chapter?: number };
      if (this.layerKind(layer) !== 'text') throw new HttpError(400, 'Chỉ nhập được vào lớp văn bản.');
      const srcs = (await expandZips((body.files as FileLike[]).map(toSrc))).filter((f) => isDocName(f.name));
      if (!srcs.length) throw new HttpError(400, 'Không có file .txt/.docx/.doc/.md nào trong phần đã chọn.');
      const ids = srcs.length === 1 && chapter ? [chapter] : null;
      await s.snapshot(`Nhập bản dịch vào lớp ${s.project.layers.find((l) => l.id === layer)?.name ?? layer}`, ids ?? [], srcs.length);
      if (ids) {
        // Một file: nhập thẳng vào chương đang mở.
        const note = await importLayerText(s, chapter!, layer, await readDocument(srcs[0]));
        await s.saveProject();
        return { chapters: ids, notes: note ? [note] : [], project: s.project, history: s.history };
      }
      const res = await importLayerFiles(s, srcs, layer, this.progress);
      return { ...res, project: s.project, history: s.history };
    });
    on('POST', '/api/layer/copy', async ({ body }) => {
      const s = this.need();
      const { from, to, chapters, overwrite } = body as { from: string; to: string; chapters?: number[]; overwrite?: boolean };
      if (this.layerKind(to) !== 'text') throw new HttpError(400, 'Lớp đích phải là lớp văn bản.');
      const ids = this.chapterIds(chapters);
      if (overwrite) await s.snapshot(`Chép lớp ${from} → ${to}`, ids, ids.length);
      let n = 0;
      if (this.layerKind(from) === 'text') n = await copyLayer(s, from, to, ids, overwrite, this.progress);
      else {
        // Lưu kết quả engine (theo từ điển, Hán Việt) thành văn bản.
        let done = 0;
        for (const id of ids) {
          this.progress('Đang dịch máy', done++, ids.length);
          const ch = await s.loadChapter(id);
          if (ch.segs.some((x) => x.t[to]) && !overwrite) continue;
          for (const seg of ch.segs) {
            seg.t[to] = this.getText(ch, seg, from);
            if (seg.mg) delete seg.mg[to];
          }
          await s.saveChapter(ch, false);
          n++;
        }
        await s.saveProject();
      }
      return { copied: n, project: s.project, history: s.history };
    });

    // ----- AI -----
    on('GET', '/api/ai/models', async () => ({ models: await listModels(this.settings.ai) }));
    on('POST', '/api/ai/test', async () => {
      const t0 = Date.now();
      const answer = await chat(this.settings.ai, [{ role: 'user', content: 'Trả lời đúng một từ: OK' }], this.settings.ai.model, 60000);
      return { ok: true, ms: Date.now() - t0, answer: answer.slice(0, 200) };
    });
    on('POST', '/api/ai/lookup', async ({ body }) => {
      const s = this.need();
      const { term, context, current } = body as { term: string; context?: string; current?: string };
      return { result: await aiLookup(this.settings.ai, term, context ?? '', { chars: s.chars, glossary: [...s.glossary, ...this.notebook], notes: s.project.settings.aiNotes, current, lang: hasHangul(term) ? 'ko' : hasHan(term) ? 'zh' : this.lang }) };
    });
    on('POST', '/api/ai/analyze', async ({ body }) => {
      const s = this.need();
      const ch = await s.loadChapter(Number(body.chapter));
      const res = await aiAnalyzeChapter(this.settings.ai, ch, s.chars, s.project.settings.aiNotes, this.lang);
      await s.saveChapter(ch);
      return res;
    });

    // ----- Xuất -----
    on('POST', '/api/export', async ({ body }) => {
      const s = this.need();
      const b = body as Partial<ExportOptions>;
      const opt: ExportOptions = {
        format: b.format ?? 'html',
        chapters: this.chapterIds(b.chapters),
        layers: b.layers?.length ? b.layers : ['raw', s.project.settings.targetLayer],
        mode: b.mode ?? 'parallel',
        glossary: b.glossary ?? true,
        fileName: b.fileName,
      };
      return { file: await exportProject(s, opt, this.getText, this.progress) };
    });

    this.defineNotebookRoutes();
    this.defineTableRoutes();
  }

  // ---------- Sổ tay từ điển cá nhân ----------

  private defineNotebookRoutes() {
    const on = this.on.bind(this);
    const lists = () => ({ glossary: this.store?.glossary ?? [], notebook: this.notebook });
    const saveScope = async (scope: 'project' | 'global') => {
      if (scope === 'project') await this.need().saveGlossary();
      else await this.saveNotebook();
    };

    on('GET', '/api/notebook', () => lists());
    /** Thêm/sửa một mục; `from` khác `scope` nghĩa là chuyển mục sang phạm vi khác. */
    on('POST', '/api/notebook/save', async ({ body }) => {
      const { scope, from } = body as { scope: 'project' | 'global'; from?: 'project' | 'global' };
      const entry = { ...(body.entry as GlossaryEntry) };
      entry.source = String(entry.source ?? '').trim();
      entry.retained = String(entry.retained ?? '').trim();
      if (!entry.source) throw new HttpError(400, 'Cần nhập cụm gốc.');
      const now = Date.now();
      entry.id ||= newId('g');
      entry.created ??= now;
      entry.updated = now;
      if (!entry.hv) entry.hv = this.reading(entry.source) || undefined;
      const target = scope === 'project' ? this.need().glossary : this.notebook;
      if (from && from !== scope) {
        if (from === 'project') this.need().glossary = this.need().glossary.filter((g) => g.id !== entry.id);
        else this.notebook = this.notebook.filter((g) => g.id !== entry.id);
        await saveScope(from);
      }
      const i = target.findIndex((g) => g.id === entry.id);
      if (i >= 0) target[i] = entry;
      else target.unshift(entry);
      await saveScope(scope);
      this.applyProjectLayers();
      return { entry, ...lists() };
    });
    on('POST', '/api/notebook/remove', async ({ body }) => {
      const { scope, ids } = body as { scope: 'project' | 'global'; ids: string[] };
      const gone = new Set(ids);
      if (scope === 'project') this.need().glossary = this.need().glossary.filter((g) => !gone.has(g.id));
      else this.notebook = this.notebook.filter((g) => !gone.has(g.id));
      await saveScope(scope);
      this.applyProjectLayers();
      return lists();
    });
    /** Cụm này xuất hiện ở những chương nào của truyện đang mở. */
    on('POST', '/api/notebook/occurrences', async ({ body }) => {
      const s = this.need();
      const terms = (body.terms as string[]).map((t) => String(t ?? '').trim()).filter(Boolean);
      if (!terms.length) return { total: 0, chapters: [] };
      const layer = String(body.layer || s.project.settings.targetLayer);
      const zh = terms.filter(hasForeign);
      const vi = terms.filter((t) => !hasForeign(t));
      const viRe = vi.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${vi.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}])`, 'giu') : null;
      const latinRaw = this.lang === 'en';
      const out: Array<{ ch: number; title: string; count: number; seg: number; snippet: string }> = [];
      let total = 0;
      let done = 0;
      for (const meta of s.project.chapters) {
        if (s.project.chapters.length > 30) this.progress('Đang tìm trong truyện', done++, s.project.chapters.length);
        const ch = await s.loadChapter(meta.id);
        let count = 0;
        let first = -1;
        let snippet = '';
        ch.segs.forEach((seg, i) => {
          let n = 0;
          let at = -1;
          let text = seg.raw;
          for (const z of zh) {
            let p = seg.raw.indexOf(z);
            if (p >= 0 && at < 0) at = p;
            while (p >= 0) {
              n++;
              p = seg.raw.indexOf(z, p + z.length);
            }
          }
          // Truyện tiếng Anh: cụm Latin có thể là cụm gốc, nên tìm trong raw trước.
          if (viRe && latinRaw)
            for (const m of seg.raw.matchAll(viRe)) {
              if (at < 0) at = m.index;
              n++;
            }
          if (viRe && !(latinRaw && n)) {
            const t = seg.t[layer] ?? '';
            viRe.lastIndex = 0;
            let m: RegExpExecArray | null;
            while ((m = viRe.exec(t))) {
              if (!n && at < 0) {
                at = m.index;
                text = t;
              }
              n++;
            }
          }
          if (n) {
            if (first < 0) {
              first = i;
              snippet = text.slice(Math.max(0, at - 18), at + 42);
            }
            count += n;
          }
        });
        if (count) {
          out.push({ ch: ch.id, title: ch.title, count, seg: first, snippet });
          total += count;
        }
      }
      return { total, chapters: out };
    });
    on('POST', '/api/notebook/export', async ({ body }) => {
      const { scope, format } = body as { scope: 'project' | 'global' | 'all'; format: 'xlsx' | 'csv' | 'json' | 'md' | 'qt' };
      const proj = scope !== 'global' && this.store ? this.store.glossary : [];
      const glob = scope !== 'project' ? this.notebook : [];
      const all = [...proj, ...glob];
      const base = scope === 'project' && this.store ? `so-tay-${safeName(this.store.project.name)}` : scope === 'global' ? 'so-tay-chung' : 'so-tay';
      let file: ExportFile;
      if (format === 'json') {
        const data = { format: 'truyen-studio-notebook', version: 1, exported: new Date().toISOString(), project: this.store?.project.name ?? null, entries: [...proj.map((g) => ({ ...g, scope: 'project' })), ...glob.map((g) => ({ ...g, scope: 'global' }))] };
        file = { name: base + '.json', mime: MIME.json, data: new TextEncoder().encode(JSON.stringify(data, null, 1)) };
      } else if (format === 'csv') file = { name: base + '.csv', mime: MIME.csv, data: new TextEncoder().encode('﻿' + notesCsv(all)) };
      else if (format === 'md') file = { name: base + '.md', mime: MIME.md, data: new TextEncoder().encode(['# Sổ tay từ điển', '', ...notesMarkdown(all)].join('\n')) };
      else if (format === 'qt') {
        // Định dạng Quick Translator: mỗi dòng "cụm gốc=cách dịch" — dùng lại được trong QT.
        const lines = all.filter((g) => g.source && g.retained).map((g) => `${g.source}=${g.retained}`);
        file = { name: base + '.txt', mime: MIME.txt, data: new TextEncoder().encode(lines.join('\n') + '\n') };
      } else {
        const ExcelJS = await loadExcel();
        const wb = new ExcelJS.Workbook();
        if (scope !== 'global') addNoteSheet(wb, 'Sổ tay (truyện)', proj);
        if (scope !== 'project') addNoteSheet(wb, 'Sổ tay (chung)', glob);
        file = { name: base + '.xlsx', mime: MIME.xlsx, data: await bookBytes(wb) };
      }
      return { file, count: all.length };
    });
  }

  // ---------- Nhập / xuất bảng (Excel, CSV) ----------

  private async parseTables(body: { file?: FileLike; text?: string }): Promise<ParsedTables> {
    const tables: ParsedTables['tables'] = [];
    if (body.text !== undefined) tables.push({ name: 'Dán từ bảng tính', rows: parseCsv(String(body.text)) });
    else if (body.file) {
      const src = toSrc(body.file);
      const name = baseName(src.name);
      const ext = extOf(name);
      const data = await src.bytes();
      if (ext === '.xlsx' || ext === '.xlsm') {
        const ExcelJS = await loadExcel();
        const wb = new ExcelJS.Workbook();
        try {
          await wb.xlsx.load(data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer);
        } catch {
          throw new HttpError(400, 'Không đọc được file Excel này (chỉ nhận .xlsx).');
        }
        wb.eachSheet((ws) => {
          const rows: string[][] = [];
          ws.eachRow((row) => {
            const cells: string[] = [];
            row.eachCell({ includeEmpty: true }, (c, col) => {
              cells[col - 1] = String(c.text ?? '').trim();
            });
            for (let i = 0; i < cells.length; i++) cells[i] ??= '';
            if (cells.some((c) => c)) rows.push(cells);
          });
          if (rows.length) tables.push({ name: ws.name, rows });
        });
      } else if (ext === '.xls') throw new HttpError(400, 'File .xls đời cũ chưa hỗ trợ — hãy lưu lại thành .xlsx hoặc .csv.');
      else if (ext === '.json') {
        let json: any;
        try {
          json = JSON.parse(new TextDecoder().decode(data));
        } catch {
          throw new HttpError(400, 'File JSON không hợp lệ.');
        }
        const entries: any[] = Array.isArray(json) ? json : Array.isArray(json?.entries) ? json.entries : [];
        const notes = entries.filter((e) => e && typeof e.source === 'string').map(({ scope: _scope, ...e }) => e as GlossaryEntry);
        if (!notes.length) throw new HttpError(400, 'File JSON không chứa mục sổ tay nào.');
        tables.push({ name: stemOf(name), rows: [NOTE_COLUMNS.map(([, h]) => h), ...notes.map((g) => NOTE_COLUMNS.map(([k]) => noteCell(g, k)))], notes });
      } else {
        const text = decodeText(data).text;
        // File từ điển kiểu QT (mỗi dòng khoá=nghĩa) cũng nhập được như bảng tên.
        const isQt = !/[,;\t]/.test(text.split(/\r?\n/, 1)[0]) && /^[^=\n]+=[^\n]*$/m.test(text);
        const rows = isQt
          ? text.split(/\r?\n/).filter((l) => l.includes('=') && !l.startsWith('#')).map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()])
          : parseCsv(text);
        tables.push({ name: stemOf(name), rows });
      }
    }
    if (!tables.some((t) => t.rows.length)) throw new HttpError(400, 'Không có dòng dữ liệu nào.');
    this.parsed = { token: newId('t'), tables };
    return this.parsed;
  }

  private defineTableRoutes() {
    const on = this.on.bind(this);

    on('POST', '/api/tables/parse', async ({ body }) => {
      const p = await this.parseTables(body);
      return {
        token: p.token,
        kinds: KIND_LABEL,
        fields: Object.fromEntries(Object.entries(FIELDS).map(([k, list]) => [k, list.map((f) => ({ key: f.key, label: f.label, required: !!f.required }))])),
        sheets: p.tables.map((t, index) => {
          const kind: TableKind = t.notes ? 'notes' : guessKind(t.name, t.rows[0] ?? []);
          const header = looksLikeHeader(kind, t.rows[0] ?? []);
          const width = t.rows.reduce((m, r) => Math.max(m, r.length), 0);
          return {
            index,
            name: t.name,
            kind,
            header,
            cols: header ? guessColumns(kind, t.rows[0]) : defaultColumns(kind, width),
            width,
            first: t.rows[0] ?? [],
            sample: t.rows.slice(0, 7),
            total: t.rows.length,
            fixed: !!t.notes,
          };
        }),
      };
    });

    /**
     * Áp bảng đã đọc vào truyện. dry = chỉ đếm (thêm mới / cập nhật / giữ nguyên) để xem trước.
     * picks: mỗi sheet một lựa chọn {sheet, kind, header, cols}.
     */
    on('POST', '/api/tables/apply', async ({ body }) => {
      const b = body as {
        token: string;
        picks: Array<{ sheet: number; kind: TableKind; header: boolean; cols: Record<string, number> }>;
        mode: MergeMode;
        noteScope?: 'project' | 'global';
        charNames?: boolean;
        dry?: boolean;
      };
      if (!this.parsed || this.parsed.token !== b.token) throw new HttpError(400, 'Bảng đã hết hạn — hãy chọn lại file.');
      const noteScope = b.noteScope ?? 'project';
      const s = noteScope === 'global' && b.picks.every((p) => p.kind === 'notes') ? this.store : this.need();
      let names = new Map(s?.names ?? []);
      let vp = new Map(s?.vp ?? []);
      let chars = s?.chars ?? [];
      let address = s?.address ?? [];
      let projNotes = s?.glossary ?? [];
      let globNotes = this.notebook;
      const results: Array<{ sheet: number; kind: TableKind; stat: MergeStat; warnings: string[] }> = [];
      // Nhân vật trước, để bảng xưng hô trong cùng file tìm thấy người nói/người nghe.
      const order: TableKind[] = ['chars', 'names', 'vp', 'address', 'notes'];
      const picks = b.picks.slice().sort((x, y) => order.indexOf(x.kind) - order.indexOf(y.kind));
      for (const p of picks) {
        const t = this.parsed.tables[p.sheet];
        if (!t) continue;
        const rows = p.header ? t.rows.slice(1) : t.rows;
        let stat: MergeStat = { added: 0, updated: 0, same: 0 };
        let warnings: string[] = [];
        if (p.kind === 'names' || p.kind === 'vp') {
          const c = rowsToPairs(rows, p.cols);
          const m = mergePairs(p.kind === 'names' ? names : vp, c.items, b.mode);
          if (p.kind === 'names') names = m.map;
          else vp = m.map;
          stat = m.stat;
          warnings = c.warnings;
        } else if (p.kind === 'chars') {
          const c = rowsToChars(rows, p.cols);
          const m = mergeChars(chars, c.items, b.mode);
          chars = m.list;
          stat = m.stat;
          warnings = c.warnings;
          if (b.charNames !== false) for (const ch of c.items) if (!names.has(ch.zh[0])) names.set(ch.zh[0], ch.vi);
        } else if (p.kind === 'address') {
          const c = rowsToAddress(rows, p.cols, chars);
          const m = mergeAddress(address, c.items, b.mode);
          address = m.list;
          stat = m.stat;
          warnings = c.warnings;
        } else {
          const c = t.notes ? { items: t.notes.map((g) => ({ ...g })), warnings: [] } : rowsToNotes(rows, p.cols);
          for (const g of c.items) if (!g.hv) g.hv = this.reading(g.source) || undefined;
          const m = mergeNotes(noteScope === 'global' ? globNotes : projNotes, c.items, b.mode);
          if (noteScope === 'global') globNotes = m.list;
          else projNotes = m.list;
          stat = m.stat;
          warnings = c.warnings;
        }
        results.push({ sheet: p.sheet, kind: p.kind, stat, warnings: warnings.slice(0, 30) });
      }
      if (b.dry) return { results };
      if (s) {
        s.names = names;
        s.vp = vp;
        s.chars = chars;
        // Bỏ quy tắc xưng hô trỏ tới nhân vật đã không còn (khi thay toàn bộ bảng nhân vật).
        const ids = new Set(chars.map((c) => c.id));
        s.address = address.filter((r) => ids.has(r.speaker) && ids.has(r.listener));
        s.glossary = projNotes;
        await Promise.all([s.saveDict(), s.saveChars(), s.saveAddress(), s.saveGlossary()]);
      }
      if (globNotes !== this.notebook) {
        this.notebook = globNotes;
        await this.saveNotebook();
      }
      this.applyProjectLayers();
      this.parsed = null;
      return { results, payload: this.store ? this.payload() : null, notebook: this.notebook };
    });

    /** Xuất bảng đang có (cũng là file mẫu để điền rồi nhập lại). */
    on('POST', '/api/tables/export', async ({ body }) => {
      const s = this.need();
      const { what, format } = body as { what: 'all' | 'names' | 'vp' | 'chars' | 'address'; format: 'xlsx' | 'csv' };
      const base = safeName(s.project.name);
      if (format === 'csv') {
        const charName = (id: string) => s.chars.find((c) => c.id === id)?.vi ?? id;
        const rows: unknown[][] =
          what === 'chars'
            ? [['Tên Việt', 'Trong raw', 'Cách gọi khác', 'Vai', 'Ngôi ba', 'Màu', 'Ghi chú'], ...s.chars.map((c) => [c.vi, c.zh.join('，'), c.viAlt.join(', '), c.role, c.third, c.color ?? '', c.note ?? ''])]
            : what === 'address'
              ? [
                  ['Người nói', 'Người nghe', 'Tự xưng', 'Gọi đối phương', 'Từ cần đổi (tự xưng)', 'Từ cần đổi (gọi)', 'Từ chương', 'Đến chương', 'Đang bật', 'Ghi chú'],
                  ...s.address.map((r) => [charName(r.speaker), charName(r.listener), r.self, r.other, r.selfFrom.join(', '), r.otherFrom.join(', '), r.chFrom ?? '', r.chTo ?? '', r.enabled ? 'có' : 'không', r.note ?? '']),
                ]
              : [['Bản gốc', 'Tiếng Việt'], ...(what === 'vp' ? s.vp : s.names).entries()];
        const label = { chars: 'nhan-vat', address: 'xung-ho', vp: 'vietphrase', names: 'ten-rieng', all: 'ten-rieng' }[what];
        return { file: { name: `${base}-${label}.csv`, mime: MIME.csv, data: new TextEncoder().encode('﻿' + toCsv(rows)) } satisfies ExportFile };
      }
      const ExcelJS = await loadExcel();
      const wb = new ExcelJS.Workbook();
      if (what === 'all' || what === 'names' || what === 'vp') addNameSheets(wb, s);
      if (what === 'all' || what === 'chars' || what === 'address') addCharSheets(wb, s);
      if (what === 'all') addNoteSheet(wb, 'Sổ tay', s.glossary);
      return { file: { name: `${base}-bang-ten-nhan-vat.xlsx`, mime: MIME.xlsx, data: await bookBytes(wb) } satisfies ExportFile };
    });
  }
}

function stemOf(name: string): string {
  return name.replace(/\.[^.]+$/, '');
}
