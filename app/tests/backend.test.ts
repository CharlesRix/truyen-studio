import { unzipSync } from 'fflate';
import iconv from 'iconv-lite';
import { describe, expect, it } from 'vitest';
import { docxToText } from '../src/backend/docs';
import { Service } from '../src/backend/service';
import { MemHost } from '../src/backend/vault';
import { decodeText } from '../src/core/import/decode';
import { parseCsv, parseRefs } from '../src/core/tables/tables';

const DICTS = [
  { name: 'VietPhrase.txt', text: '我=ta\n你=ngươi\n休息=nghỉ ngơi\n吧=đi\n说=nói\n道=nói\n看着=nhìn\n' },
  { name: 'Names.txt', text: '玉仙宗=Ngọc Tiên Tông\n' },
  { name: 'ChinesePhienAmWords.txt', text: '沈=thẩm\n辞=từ\n秋=thu\n谢=tạ\n翎=linh\n剑=kiếm\n心=tâm\n' },
];

const RAW = ['第1章 开端', '谢翎看着沈辞秋说：“你休息吧。”', '沈辞秋道：“我休息。”', '第2章 剑心', '谢翎说：“剑心。”'].join('\n');

async function setup() {
  const host = new MemHost(DICTS);
  const svc = new Service(host);
  await svc.boot();
  const p = await svc.handle('POST', '/api/project/create', { name: 'Thử' });
  return { host, svc, p };
}

describe('giải mã và đọc tài liệu', () => {
  it('nhận GB18030, Big5 và UTF-16', () => {
    const text = '第一章 他说这个事情没有那么简单，我们还是要看看。';
    expect(decodeText(iconv.encode(text, 'gb18030')).text).toBe(text);
    const trad = '第一章 他說這個事情沒有那麼簡單，我們還是要看看。';
    expect(decodeText(iconv.encode(trad, 'big5')).text).toBe(trad);
    expect(decodeText(iconv.encode(text, 'utf-16le', { addBOM: true })).text).toBe(text);
  });
  it('lấy văn bản từ docx', async () => {
    const { Document, Packer, Paragraph } = await import('docx');
    const doc = new Document({ sections: [{ children: [new Paragraph('第1章 开端'), new Paragraph('他说：“走 & 吧”')] }] });
    const text = docxToText(new Uint8Array(await Packer.toArrayBuffer(doc)));
    expect(text.split('\n').filter(Boolean)).toEqual(['第1章 开端', '他说：“走 & 吧”']);
  });
});

describe('dịch vụ: truyện, nhập, hiệu đính, xuất', () => {
  it('nhập raw GB18030, tự tách chương, dịch máy và hoàn tác', async () => {
    const { svc } = await setup();
    const r = await svc.handle('POST', '/api/import/raw', { files: [{ name: 'truyen.txt', data: new Uint8Array(iconv.encode(RAW, 'gb18030')) }], mode: 'auto' });
    expect(r.chapters).toEqual([1, 2]);
    const ch = await svc.handle('GET', '/api/chapter/1');
    expect(ch.chapter.segs.map((s: any) => s.raw)).toContain('沈辞秋道：“我休息。”');

    await svc.handle('POST', '/api/layer/copy', { from: 'vp', to: 'tho' });
    const ch1 = (await svc.handle('GET', '/api/chapter/1')).chapter;
    expect(ch1.segs.some((s: any) => /nghỉ ngơi/.test(s.t.tho))).toBe(true);

    // Nhập bản dịch theo số chương trong tên file.
    const lay = await svc.handle('POST', '/api/import/layer', {
      layer: 'edit',
      files: [
        { name: 'ban/chuong_01.txt', data: new TextEncoder().encode('Chương 1\nTạ Linh nhìn Thẩm Từ Thu nói: "Ngươi nghỉ ngơi đi."\nThẩm Từ Thu nói: "Ta nghỉ ngơi."') },
        { name: 'ban/chuong_09.txt', data: new TextEncoder().encode('lạc') },
      ],
    });
    expect(lay.chapters).toEqual([1]);
    expect(lay.notes.join(' ')).toContain('chuong_09.txt');

    // Tìm/thay hàng loạt rồi hoàn tác.
    const props = await svc.handle('POST', '/api/proposals', { type: 'replace', spec: { find: 'Ngươi', replace: 'Huynh', scope: 'all', matchCase: true, wholeWord: true } });
    expect(props.proposals.length).toBe(1);
    const ap = await svc.handle('POST', '/api/apply', { proposals: props.proposals, label: 'thử' });
    expect(ap.applied).toBe(1);
    expect((await svc.handle('GET', '/api/chapter/1')).chapter.segs[1].t.edit).toContain('Huynh nghỉ ngơi');
    await svc.handle('POST', '/api/undo', {});
    expect((await svc.handle('GET', '/api/chapter/1')).chapter.segs[1].t.edit).toContain('Ngươi nghỉ ngơi');
  });

  it('xuất mọi định dạng và mở lại gói .qtpkg thành truyện mới', async () => {
    const { svc, host } = await setup();
    await svc.handle('POST', '/api/import/raw', { files: [{ name: 'a.txt', data: new TextEncoder().encode(RAW) }] });
    await svc.handle('POST', '/api/layer/copy', { from: 'vp', to: 'edit' });
    for (const format of ['docx', 'xlsx', 'html', 'md', 'txt'] as const) {
      const { file } = await svc.handle('POST', '/api/export', { format, layers: ['raw', 'edit'], mode: 'parallel', glossary: true });
      expect(file.data.length).toBeGreaterThan(200);
      if (format === 'txt') expect(Object.keys(unzipSync(file.data)).some((k) => k.endsWith('chuong_001.txt'))).toBe(true);
    }
    const { file } = await svc.handle('POST', '/api/export', { format: 'qtpkg', layers: [] });
    const p2 = await svc.handle('POST', '/api/project/import', { files: [{ name: 'goi.qtpkg', data: file.data }] });
    expect(p2.project.chapters.length).toBe(2);
    expect((await host.projects()).length).toBe(2);
    // Xoá truyện vừa nhập.
    const st = await svc.handle('POST', '/api/project/delete', { id: p2.dir });
    expect(st.projects.length).toBe(1);
    expect(st.open).toBe(false);
  });

  it('nhập hàng nghìn chương từ một file lớn', async () => {
    const { svc } = await setup();
    const big: string[] = [];
    for (let i = 1; i <= 1200; i++) big.push(`第${i}章 标题`, '谢翎说：“你休息吧。”', '沈辞秋道：“我休息。”');
    const r = await svc.handle('POST', '/api/import/raw', { files: [{ name: 'big.txt', data: new TextEncoder().encode(big.join('\n')) }] });
    expect(r.chapters.length).toBe(1200);
    expect(r.project.chapters[1199].id).toBe(1200);
    const hits = await svc.handle('POST', '/api/search', { spec: { find: '休息吧', replace: '', scope: 'all' }, layers: ['raw'] });
    expect(hits.truncated).toBe(false);
    expect(hits.hits.length).toBe(1200);
    const del = await svc.handle('POST', '/api/chapters/delete', { ids: [1200] });
    expect(del.project.chapters.length).toBe(1199);
  });
});

describe('sổ tay từ điển cá nhân', () => {
  it('lưu theo truyện hoặc dùng chung, tìm chỗ nhắc tới, dùng khi dịch, xuất', async () => {
    const { svc, host } = await setup();
    await svc.handle('POST', '/api/import/raw', { files: [{ name: 'a.txt', data: new TextEncoder().encode(RAW) }] });
    const before = await svc.handle('POST', '/api/translate', { text: '剑心' });
    expect(before.paras[0].vp.map((t: any) => t.v[0]).join(' ').toLowerCase()).toContain('kiếm');

    const saved = await svc.handle('POST', '/api/notebook/save', {
      scope: 'project',
      entry: { id: '', source: '剑心', retained: 'Kiếm Tâm', kind: 'cảnh giới', meaning: 'tâm cảnh của kiếm tu', use: 'name', refs: [{ ch: 2, seg: 1 }] },
    });
    expect(saved.glossary.length).toBe(1);
    expect(saved.entry.hv).toBe('kiếm tâm');
    const after = await svc.handle('POST', '/api/translate', { text: '剑心' });
    expect(after.paras[0].vp[0].v[0]).toBe('Kiếm Tâm');

    const occ = await svc.handle('POST', '/api/notebook/occurrences', { terms: ['剑心'] });
    expect(occ.chapters.map((c: any) => c.ch)).toEqual([2]);
    expect(occ.total).toBe(2);

    // Chuyển sang sổ tay chung: vẫn có hiệu lực ở truyện khác.
    const moved = await svc.handle('POST', '/api/notebook/save', { scope: 'global', from: 'project', entry: saved.entry });
    expect(moved.glossary.length).toBe(0);
    expect(moved.notebook.length).toBe(1);
    await svc.handle('POST', '/api/project/create', { name: 'Truyện khác' });
    expect((await svc.handle('POST', '/api/translate', { text: '剑心' })).paras[0].vp[0].v[0]).toBe('Kiếm Tâm');
    expect(JSON.parse((await host.getGlobal('notebook.json'))!).length).toBe(1);

    const json = await svc.handle('POST', '/api/notebook/export', { scope: 'all', format: 'json' });
    expect(JSON.parse(new TextDecoder().decode(json.file.data)).entries[0].source).toBe('剑心');
    const qt = await svc.handle('POST', '/api/notebook/export', { scope: 'global', format: 'qt' });
    expect(new TextDecoder().decode(qt.file.data)).toBe('剑心=Kiếm Tâm\n');
    const xlsx = await svc.handle('POST', '/api/notebook/export', { scope: 'all', format: 'xlsx' });
    expect(xlsx.file.data.length).toBeGreaterThan(1000);

    // Nhập lại file JSON vào sổ tay của truyện mới: giữ nguyên vị trí nhắc tới.
    const parsed = await svc.handle('POST', '/api/tables/parse', { file: { name: 'so-tay.json', data: json.file.data } });
    expect(parsed.sheets[0].kind).toBe('notes');
    const ap = await svc.handle('POST', '/api/tables/apply', { token: parsed.token, picks: [{ sheet: 0, kind: 'notes', header: true, cols: parsed.sheets[0].cols }], mode: 'merge', noteScope: 'project' });
    expect(ap.payload.glossary[0].refs).toEqual([{ ch: 2, seg: 1 }]);
  });
});

describe('nhập bảng tên và nhân vật từ Excel/CSV', () => {
  it('đọc CSV có ngoặc kép, dấu chấm phẩy và vị trí chương', () => {
    expect(parseCsv('﻿a;b\n"x;1";"y ""z"""\n')).toEqual([['a', 'b'], ['x;1', 'y "z"']]);
    expect(parseCsv('a\tb\r\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseRefs('ch.59¶12; 60, Truyện A ch.3')).toEqual([{ ch: 59, seg: 11 }, { ch: 60 }, { ch: 3, title: 'Truyện A' }]);
  });

  it('xem trước rồi gộp nhân vật, xưng hô, tên riêng', async () => {
    const { svc } = await setup();
    const csv = 'Tên Việt,Trong raw,Cách gọi khác,Vai,Ngôi ba\nThẩm Từ Thu,"沈辞秋，阿辞",A Từ,thụ,y\nTạ Linh,谢翎,,công,hắn\n';
    const parsed = await svc.handle('POST', '/api/tables/parse', { file: { name: 'nhan-vat.csv', data: new TextEncoder().encode(csv) } });
    const sh = parsed.sheets[0];
    expect(sh.kind).toBe('chars');
    expect(sh.header).toBe(true);
    const pick = [{ sheet: 0, kind: sh.kind, header: sh.header, cols: sh.cols }];
    const dry = await svc.handle('POST', '/api/tables/apply', { token: parsed.token, picks: pick, mode: 'merge', dry: true });
    expect(dry.results[0].stat).toEqual({ added: 2, updated: 0, same: 0 });
    const done = await svc.handle('POST', '/api/tables/apply', { token: parsed.token, picks: pick, mode: 'merge' });
    expect(done.payload.chars.map((c: any) => [c.vi, c.zh.join('|'), c.third])).toEqual([
      ['Thẩm Từ Thu', '沈辞秋|阿辞', 'y'],
      ['Tạ Linh', '谢翎', 'hắn'],
    ]);
    // Tên nhân vật tự vào Names của truyện.
    expect(Object.fromEntries(done.payload.names)['谢翎']).toBe('Tạ Linh');

    // Dán từ bảng tính: bảng xưng hô (không cần file).
    const pasted = await svc.handle('POST', '/api/tables/parse', { text: 'Người nói\tNgười nghe\tGọi đối phương\tTừ cần đổi (gọi)\nTạ Linh\tThẩm Từ Thu\thuynh\tngươi' });
    expect(pasted.sheets[0].kind).toBe('address');
    const addr = await svc.handle('POST', '/api/tables/apply', { token: pasted.token, picks: [{ sheet: 0, kind: 'address', header: true, cols: pasted.sheets[0].cols }], mode: 'merge' });
    expect(addr.payload.address[0]).toMatchObject({ other: 'huynh', otherFrom: ['ngươi'], enabled: true });

    // Xuất Excel rồi nhập lại: không có gì thay đổi.
    const { file } = await svc.handle('POST', '/api/tables/export', { what: 'all', format: 'xlsx' });
    const back = await svc.handle('POST', '/api/tables/parse', { file: { name: 'bang.xlsx', data: file.data } });
    const kinds = Object.fromEntries(back.sheets.map((s: any) => [s.name, s.kind]));
    expect(kinds).toMatchObject({ 'Tên riêng': 'names', VietPhrase: 'vp', 'Nhân vật': 'chars', 'Xưng hô': 'address' });
    const again = await svc.handle('POST', '/api/tables/apply', { token: back.token, picks: back.sheets.map((s: any) => ({ sheet: s.index, kind: s.kind, header: s.header, cols: s.cols })), mode: 'merge', dry: true });
    for (const r of again.results) expect([r.kind, r.stat.added, r.stat.updated]).toEqual([r.kind, 0, 0]);
  });
});
