// Truyện tiếng Anh và tiếng Hàn: nhận ngôn ngữ, tách chương, dịch theo từ điển, tra cứu, soát lỗi.
import iconv from 'iconv-lite';
import { describe, expect, it } from 'vitest';
import { Service } from '../src/backend/service';
import { MemHost } from '../src/backend/vault';
import { lintChapter } from '../src/core/edit/lint';
import { unwrapLines } from '../src/core/import/chapters';
import { decodeText } from '../src/core/import/decode';
import { detectLang, layersFor, rawIncludes } from '../src/core/lang/lang';
import { layout, piecesToText } from '../src/core/engine/translate';

const EN_DICT = [
  'old={a} già/cũ',
  'knight={n} hiệp sĩ',
  'draw={v} kéo/rút',
  'drew=@draw',
  'black={a} đen',
  'sword={n} kiếm/gươm',
  'open={v} mở ‖ {a} mở',
  'door={n} cửa',
  'give up={v} bỏ cuộc/từ bỏ',
  'king={n} vua',
].join('\n');
const KO_DICT = ['검={n:劍} kiếm', '문={n:門} cửa', '열다={v~열어,여니,여는,엽니다} mở', '뽑다={v~뽑아,뽑으니,뽑는} rút/nhổ', '남자={n:男子} người đàn ông/con trai', '붉다={a~붉어,붉으니,붉은} đỏ', '검술={n:劍術} kiếm thuật', '배우다={v~배워,배우니} học'].join('\n');
const DICTS = [
  { name: 'VietPhrase.txt', text: '我=ta\n说=nói\n' },
  { name: 'Names.txt', text: '玉仙宗=Ngọc Tiên Tông\n' },
  { name: 'ChinesePhienAmWords.txt', text: '劍=kiếm\n門=môn\n術=thuật\n男=nam\n子=tử\n沈=thẩm\n' },
  { name: 'EnViet.txt', text: EN_DICT },
  { name: 'KoViet.txt', text: KO_DICT },
];

const EN_RAW = `Chapter 1: The Black Sword

The old knight drew his black sword. Kael was not afraid of him.

"You will not give up," Kael said to the king.

Chapter 2: The Door

He opened the door and it was the old king who had been waiting for Kael.`;
const KO_RAW = `1화 검은 문

남자가 문을 열었다. 그는 붉은 검을 뽑았다.

"너는 누구냐?" 김도현이 물었다.

2화 검술

김도현은 검술을 배웠다. 그리고 문을 열고 검을 뽑았다.`;

const bytes = (s: string) => new TextEncoder().encode(s);
async function open(raw: string | Uint8Array, lang?: string) {
  const svc = new Service(new MemHost(DICTS));
  await svc.boot();
  await svc.handle('POST', '/api/project/create', { name: 'Thử' });
  const r = await svc.handle('POST', '/api/import/raw', { files: [{ name: 'a.txt', data: typeof raw === 'string' ? bytes(raw) : raw }], mode: 'auto', lang });
  return { svc, r };
}
async function machine(svc: Service, ch: number, kind: 'vp' | 'hv' = 'vp'): Promise<string[]> {
  const c = await svc.handle('GET', `/api/chapter/${ch}`);
  return c.chapter.segs.map((s: any, i: number) => piecesToText(layout(c.conv[i][kind], s.raw, 'one', kind === 'vp')));
}

describe('nhận ngôn ngữ', () => {
  it('phân biệt Trung, Anh, Hàn và không nhầm tiếng Việt', () => {
    expect(detectLang(EN_RAW)).toBe('en');
    expect(detectLang(KO_RAW)).toBe('ko');
    expect(detectLang('第1章 开端\n沈辞秋道：“我休息。”')).toBe('zh');
    expect(detectLang('Hắn nhìn thanh kiếm trong tay, không nói một lời nào với người đối diện.')).not.toBe('en');
  });
  it('lớp phiên âm chỉ có ở tiếng Trung và tiếng Hàn, tên tự đặt được giữ', () => {
    const zh = layersFor('zh', [{ id: 'raw', name: 'Trung', kind: 'raw' }, { id: 'vp', name: 'Của tôi', kind: 'vp' }]);
    expect(zh.map((l) => l.id)).toEqual(['raw', 'hv', 'vp']);
    const en = layersFor('en', zh);
    expect(en.map((l) => l.name)).toEqual(['Anh', 'Của tôi']);
    expect(layersFor('zh', en).map((l) => l.kind)).toEqual(['raw', 'hv', 'vp']);
  });
  it('tên chữ Latin phải trọn từ', () => {
    expect(rawIncludes('Kaelin left.', 'Kael')).toBe(false);
    expect(rawIncludes("Kael's sword", 'Kael')).toBe(true);
    expect(rawIncludes('김도현은', '김도현')).toBe(true);
  });
  it('đọc file EUC-KR', () => {
    const text = '1화 시작\n그는 문을 열었다. 남자가 천천히 고개를 끄덕였다.';
    expect(decodeText(new Uint8Array(iconv.encode(text, 'euc-kr'))).text).toBe(text);
  });
  it('nối lại các dòng bị ngắt giữa câu của sách tiếng Anh', () => {
    const wrapped = Array.from({ length: 12 }, () => 'The old knight walked slowly along the narrow road toward the burning\ntower and he did not look back at the men who were following him home.').join('\n\n');
    const out = unwrapLines(wrapped).split('\n').filter(Boolean);
    expect(out).toHaveLength(12);
    expect(out[0]).toContain('burning tower');
  });
});

describe('truyện tiếng Anh', () => {
  it('tự nhận, tách chương, bỏ lớp Hán Việt và dịch theo từ điển', async () => {
    const { svc, r } = await open(EN_RAW);
    expect(r.project.settings.lang).toBe('en');
    expect(r.chapters).toEqual([1, 2]);
    expect(r.project.layers.some((l: any) => l.kind === 'hv')).toBe(false);
    expect(r.notes.join(' ')).toContain('tiếng Anh');
    const text = (await machine(svc, 1)).join('\n');
    // Tính từ và sở hữu đứng sau danh từ, động từ bất quy tắc về nguyên dạng.
    expect(text).toContain('Chương 1: Kiếm đen');
    expect(text).toMatch(/hiệp sĩ già/i);
    expect(text).toMatch(/Kael không sợ hắn/);
    expect(text).toMatch(/không từ bỏ/i);
  });
  it('tra được từ đã chia và tên riêng của truyện thắng từ điển', async () => {
    const { svc } = await open(EN_RAW);
    const q = await svc.handle('GET', '/api/lookup?q=drew');
    expect(q.lang).toBe('en');
    expect(q.entries.some((e: any) => e.key === 'draw' && /rút/.test(e.value))).toBe(true);
    await svc.handle('POST', '/api/dict', { dict: 'names', key: 'Kael', value: 'Khải Nhĩ' });
    expect((await machine(svc, 1)).join('\n')).toContain('Khải Nhĩ');
  });
});

describe('truyện tiếng Hàn', () => {
  it('tự nhận, tách chương và đổi trật tự câu', async () => {
    const { svc, r } = await open(KO_RAW);
    expect(r.project.settings.lang).toBe('ko');
    expect(r.chapters).toEqual([1, 2]);
    const text = (await machine(svc, 1)).join('\n');
    // Động từ cuối câu được đưa lên trước tân ngữ.
    expect(text).toMatch(/người đàn ông (đã )?mở cửa/i);
    expect(text).toMatch(/rút ra kiếm đỏ/i);
    // Tiêu đề chương, tên người, và 검은 (đen) không lẫn với 검 + 은 (thanh kiếm).
    expect(text).toContain('Chương 1: Cửa đen');
    expect(text).toContain('Kim Dohyeon');
    const hv = (await machine(svc, 2, 'hv')).join('\n');
    expect(hv).toMatch(/kiếm thuật/i);
  });
  it('tra được từ dính trợ từ và động từ đã chia', async () => {
    const { svc } = await open(KO_RAW);
    const n = await svc.handle('GET', '/api/lookup?q=' + encodeURIComponent('검술을'));
    expect(n.entries.some((e: any) => e.key === '검술')).toBe(true);
    const v = await svc.handle('GET', '/api/lookup?q=' + encodeURIComponent('열었다'));
    expect(v.entries.some((e: any) => e.key === '열다' && /mở/.test(e.value))).toBe(true);
  });
});

describe('đổi ngôn ngữ và dịch nhanh', () => {
  it('đổi ngôn ngữ của truyện thì đổi lớp và từ điển', async () => {
    const { svc } = await open(EN_RAW, 'zh');
    expect((await svc.handle('GET', '/api/state')).lang).toBe('zh');
    const r = await svc.handle('PUT', '/api/project/settings', { settings: { lang: 'en' } });
    expect(r.project.layers.find((l: any) => l.kind === 'raw').name).toBe('Anh');
    expect((await svc.handle('GET', '/api/state')).lang).toBe('en');
    expect((await machine(svc, 1)).join('\n')).toMatch(/hiệp sĩ già/i);
  });
  it('dịch nhanh nhận ngôn ngữ riêng cho từng lần dán', async () => {
    const { svc } = await open(EN_RAW);
    expect((await svc.handle('POST', '/api/translate', { text: '남자가 문을 열었다.' })).lang).toBe('ko');
    const zh = await svc.handle('POST', '/api/translate', { text: '我说' });
    expect(zh.lang).toBe('zh');
    expect(piecesToText(layout(zh.paras[0].vp, '我说', 'one'))).toMatch(/ta nói/i);
    // Truyện đang mở vẫn dùng từ điển tiếng Anh.
    expect((await machine(svc, 1)).join('\n')).toMatch(/kiếm đen/i);
  });
  it('thiếu từ điển thì báo rõ, không hỏng việc khác', async () => {
    const svc = new Service(new MemHost(DICTS.filter((d) => d.name !== 'EnViet.txt')));
    await svc.boot();
    const r = await svc.handle('POST', '/api/translate', { text: 'The old knight drew his sword and he was not afraid.' });
    expect(r.lang).toBe('en');
    expect(r.error).toMatch(/từ điển/i);
  });
});

describe('soát lỗi', () => {
  it('bắt câu tiếng Anh và chữ Hàn còn sót trong bản dịch', () => {
    const ch = {
      id: 1,
      title: '',
      segs: [
        { raw: 'The old knight drew his black sword.', t: { edit: 'The old knight drew his black sword.' } },
        { raw: 'Kael opened the door.', t: { edit: 'Kael mở cửa.' } },
        { raw: '남자가 문을 열었다.', t: { edit: 'Người 남자 mở cửa.' } },
      ],
    } as any;
    const { issues } = lintChapter(ch, 'edit', { chars: [], names: [], ellipsis: '...', quoteStyle: 'straight' } as any);
    const segs = issues.filter((i) => i.type === 'untranslated').map((i: any) => i.seg);
    expect(segs).toContain(0);
    expect(segs).toContain(2);
    expect(segs).not.toContain(1);
  });
});
