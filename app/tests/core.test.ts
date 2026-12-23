import { describe, expect, it } from 'vitest';
import { alignParagraphs, applyAlignment, dropSourceLines } from '../src/core/align/align';
import { attributeChapter, CharIndex } from '../src/core/dialogue/attribute';
import { narrationSpans, quoteSpans } from '../src/core/dialogue/quotes';
import { buildLayer, DictSet, parseCedict, parseDict } from '../src/core/dict/dictset';
import { wordDiff } from '../src/core/edit/diff';
import { lintChapter } from '../src/core/edit/lint';
import { replaceProposals } from '../src/core/edit/replace';
import { parseChineseNumber, parseDigits } from '../src/core/engine/numbers';
import { hanviet, translate } from '../src/core/engine/translate';
import { splitChapters } from '../src/core/import/chapters';
import { addressProposals, applyEdits, thirdPersonProposals } from '../src/core/pronoun/proposals';
import { matchCase, splitParagraphs, wordRegex } from '../src/core/text';
import type { AddressRule, Chapter, Character } from '../src/core/types';

function dicts(): DictSet {
  const d = new DictSet();
  d.vp = buildLayer('vp', parseDict('我=ta/tôi\n你=ngươi\n他=hắn\n是=là\n的=\n师兄=sư huynh\n大师兄=đại sư huynh\n药=thuốc/dược\n一碗=một chén\n吃=ăn\n三=ba\n十=mười\n三十=ba mươi\n说=nói\n'));
  d.names = buildLayer('names', parseDict('玉仙宗=Ngọc Tiên Tông\n'));
  d.projNames = buildLayer('proj', parseDict('沈辞秋=Thẩm Từ Thu\n谢翎=Tạ Linh\n'));
  d.pronouns = buildLayer('pn', parseDict('他们=bọn họ\n'));
  d.hv = parseDict('沈=thẩm\n辞=từ\n秋=thu\n是=thị\n大=đại\n师=sư\n兄=huynh\n玉=ngọc\n仙=tiên\n宗=tông\n倍=bội\n');
  d.setRules('<n:1-4>倍 = gấp {0} lần\n{0}的药=thuốc của {0}\n');
  return d;
}

describe('từ điển', () => {
  it('đọc file kiểu QT, giữ mục đầu tiên', () => {
    const m = parseDict('﻿# chú thích\n你=ngươi\n你=cậu\n\n坏行\n的=\n');
    expect(m.get('你')).toBe('ngươi');
    expect(m.get('的')).toBe('');
    expect(m.size).toBe(2);
  });
  it('đọc CC-CEDICT theo cả giản thể và phồn thể', () => {
    const m = parseCedict('# c\n師兄 师兄 [shi1 xiong1] /senior male fellow student/elder brother (address)/\n');
    expect(m.get('师兄')).toContain('senior male');
    expect(m.get('師兄')).toContain('[shi1 xiong1]');
  });
});

describe('engine', () => {
  const d = dicts();
  it('Names của truyện thắng, khớp cụm dài nhất, viết hoa đầu câu', () => {
    expect(translate('沈辞秋是玉仙宗大师兄。', d)).toBe('Thẩm Từ Thu là Ngọc Tiên Tông đại sư huynh.');
  });
  it('xử lý dấu câu và lời thoại', () => {
    expect(translate('谢翎说：“你吃药。”', d)).toBe('Tạ Linh nói: "Ngươi ăn thuốc."');
  });
  it('luật nhân dạng token và dạng {0}', () => {
    expect(translate('三倍', d)).toBe('Gấp ba lần');
    expect(translate('三十倍', d, { numberStyle: 'digits', useRules: true, nameFirst: false })).toBe('Gấp 30 lần');
    expect(translate('沈辞秋的药', d)).toBe('Thuốc của Thẩm Từ Thu');
  });
  it('tiêu đề chương', () => {
    expect(translate('第59章', d)).toBe('Chương 59');
    expect(translate('第三十章', d)).toBe('Chương 30');
  });
  it('phiên âm Hán Việt', () => {
    expect(hanviet('沈辞秋是大师兄。', d)).toBe('thẩm từ thu thị đại sư huynh.');
  });
});

describe('số Hán', () => {
  it('đổi số', () => {
    expect(parseChineseNumber('三万五千')).toBe(35000);
    expect(parseChineseNumber('二十')).toBe(20);
    expect(parseChineseNumber('十九')).toBe(19);
    expect(parseChineseNumber('3万')).toBe(30000);
    expect(parseChineseNumber('一百零五')).toBe(105);
    expect(parseDigits('二〇二四')).toBe('2024');
  });
});

describe('văn bản', () => {
  it('tách đoạn và chương', () => {
    expect(splitParagraphs('　　第1章\n\n　　一。\n')).toEqual(['第1章', '一。']);
    const chs = splitChapters('第1章\n甲\n乙\n第二章 标题\n丙');
    expect(chs.map((c) => c.paras.length)).toEqual([3, 2]);
  });
  it('khớp nguyên từ tiếng Việt và giữ hoa thường', () => {
    const re = wordRegex(['ngươi']);
    expect('Ngươi và ngươiX, người'.match(re)).toEqual(['Ngươi']);
    expect(matchCase('Ngươi', 'huynh')).toBe('Huynh');
    expect(matchCase('ngươi', 'huynh')).toBe('huynh');
  });
});

describe('lời thoại', () => {
  it('tách lời thoại và lời kể', () => {
    const t = '谢翎说：“你好。”他笑了，“走吧。”';
    const q = quoteSpans(t);
    expect(q.map((s) => t.slice(s.s, s.e))).toEqual(['你好。', '走吧。']);
    expect(narrationSpans(t, q).map((s) => t.slice(s.s, s.e))).toEqual(['谢翎说：', '他笑了，']);
    const v = 'Tạ Linh nói: "Chào." Hắn cười, "Đi thôi."';
    expect(quoteSpans(v).map((s) => v.slice(s.s, s.e))).toEqual(['Chào.', 'Đi thôi.']);
  });
});

const chars: Character[] = [
  { id: 'tham', zh: ['沈辞秋', '阿辞'], vi: 'Thẩm Từ Thu', viAlt: ['A Từ'], role: 'thụ', third: 'y' },
  { id: 'ta', zh: ['谢翎'], vi: 'Tạ Linh', viAlt: [], role: 'công', third: 'hắn' },
  { id: 'mo', zh: ['慕子晨'], vi: 'Mộ Tử Thần', viAlt: [], role: 'phụ', third: '' },
];
const rules: AddressRule[] = [
  { id: 'ta-tham', speaker: 'ta', listener: 'tham', self: '', other: 'huynh', selfFrom: [], otherFrom: ['ngươi'], enabled: true },
];

function chapter(rows: Array<[string, string]>): Chapter {
  return { id: 1, title: 'c', segs: rows.map(([raw, vi], i) => ({ id: i, raw, t: { edit: vi } })) };
}

describe('gán người nói', () => {
  const idx = new CharIndex(chars);
  it('nhận lời dẫn trước, tên sau lời thoại và luân phiên lượt', () => {
    const paras = [
      '沈辞秋静静看着他。谢翎莞尔：“告诉你一个秘密。”',
      '“我不信。”沈辞秋说。',
      '“别不信啊。”',
      '“……”',
    ];
    const res = attributeChapter(paras, idx);
    expect(res[0].attrs[0].slice(0, 2)).toEqual(['ta', 'tham']);
    expect(res[1].attrs[0].slice(0, 2)).toEqual(['tham', 'ta']);
    expect(res[2].attrs[0].slice(0, 2)).toEqual(['ta', 'tham']);
    expect(res[3].attrs[0].slice(0, 2)).toEqual(['tham', 'ta']);
    expect(res[2].attrs[0][2]).toBeLessThan(3);
  });
  it('nhận hô ngữ làm người nghe', () => {
    const res = attributeChapter(['“谢翎，”沈辞秋面无表情，“你在说什么？”'], idx);
    expect(res[0].attrs[1].slice(0, 2)).toEqual(['tham', 'ta']);
  });
});

describe('đề xuất xưng hô', () => {
  it('chỉ đổi trong thoại của Tạ nói với Thẩm, bỏ qua số nhiều', () => {
    const ch = chapter([
      ['沈辞秋看着他。谢翎莞尔：“告诉你一个秘密，你们不懂。”', 'Thẩm Từ Thu nhìn hắn. Tạ Linh mỉm cười: "Nói cho ngươi một bí mật, các ngươi không hiểu. Ngươi nghe chứ?"'],
      ['“我不信你。”沈辞秋说。', '"Ta không tin ngươi." Thẩm Từ Thu nói.'],
    ]);
    const props = addressProposals(ch, 'edit', chars, rules);
    expect(props).toHaveLength(1);
    expect(props[0].seg).toBe(0);
    expect(props[0].edits.map((e) => e.o + '>' + e.n)).toEqual(['ngươi>huynh', 'Ngươi>Huynh']);
    const after = applyEdits(props[0].before, props[0].edits);
    expect(after).toBe('Thẩm Từ Thu nhìn hắn. Tạ Linh mỉm cười: "Nói cho huynh một bí mật, các ngươi không hiểu. Huynh nghe chứ?"');
  });
  it('không đề xuất lại mục đã bỏ qua', () => {
    const ch = chapter([['谢翎说：“你走。”沈辞秋不动。', 'Tạ Linh nói: "Ngươi đi đi." Thẩm Từ Thu không động.']]);
    const p = addressProposals(ch, 'edit', chars, rules);
    expect(p).toHaveLength(1);
    ch.segs[0].skip = [p[0].key];
    expect(addressProposals(ch, 'edit', chars, rules)).toHaveLength(0);
  });
});

describe('đại từ ngôi ba', () => {
  it('đổi khi đoạn chỉ có một nhân vật, giữ khi có nhân vật không theo dõi', () => {
    const ch = chapter([
      ['沈辞秋咽下苦涩的药，他慢慢呼出一口气。', 'Thẩm Từ Thu nuốt thuốc đắng, hắn từ từ thở ra. Hắn mặc y phục trắng.'],
      ['慕子晨来了，沈辞秋看着他。', 'Mộ Tử Thần đến, Thẩm Từ Thu nhìn hắn.'],
    ]);
    const props = thirdPersonProposals(ch, 'edit', chars);
    expect(props).toHaveLength(1);
    expect(props[0].seg).toBe(0);
    expect(applyEdits(props[0].before, props[0].edits)).toBe('Thẩm Từ Thu nuốt thuốc đắng, y từ từ thở ra. Y mặc y phục trắng.');
  });
  it('không đụng tới lời thoại và dùng kết quả AI khi có', () => {
    const ch = chapter([['谢翎看着他，“他是谁？”', 'Tạ Linh nhìn hắn, "Hắn là ai?"']]);
    ch.segs[0].an = { r: ['tham'] };
    const props = thirdPersonProposals(ch, 'edit', chars);
    expect(props).toHaveLength(1);
    expect(applyEdits(props[0].before, props[0].edits)).toBe('Tạ Linh nhìn y, "Hắn là ai?"');
  });
});

describe('căn đoạn', () => {
  it('nhận ra đoạn dịch gộp nhiều đoạn raw', () => {
    const raw = ['沈辞秋颤抖着端过一碗药。', '白瓷般的皮肤覆在他纤细的腕骨上，瘦得惊心。', '“进来。”', '谢翎走了进来，笑着看他。'];
    const vi = ['Thẩm Từ Thu run rẩy bưng một bát thuốc. Làn da trắng như sứ phủ lên cổ tay mảnh khảnh của hắn, gầy đến kinh người.', '"Vào đi."', 'Tạ Linh bước vào, cười nhìn hắn.'];
    const units = alignParagraphs(raw, vi, [['沈辞秋', 'Thẩm Từ Thu'], ['谢翎', 'Tạ Linh']]);
    expect(units.map((u) => [u.r, u.v])).toEqual([[[0, 2], [0, 1]], [[2, 3], [1, 2]], [[3, 4], [2, 3]]]);
    const segs: import('../src/core/types').Segment[] = raw.map((r, i) => ({ id: i, raw: r, t: {} }));
    applyAlignment(segs, vi, units, 'x');
    expect(segs[1].mg?.x).toBe(1);
    expect(segs[2].t.x).toBe('"Vào đi."');
  });
  it('lọc dòng tiếng Trung lẫn trong bản dịch', () => {
    expect(dropSourceLines(['沈辞秋颤抖着端过一碗药。', 'Thẩm Từ Thu run rẩy.'])).toEqual(['Thẩm Từ Thu run rẩy.']);
  });
});

describe('tìm/thay và soát lỗi', () => {
  it('thay chỉ trong lời kể', () => {
    const ch = chapter([['甲', 'Hắn nói: "Hắn đâu?"']]);
    const p = replaceProposals(ch, 'edit', { find: 'hắn', replace: 'y', regex: false, caseSensitive: false, wholeWord: true, keepCase: true, scope: 'narration' });
    expect(applyEdits(p[0].before, p[0].edits)).toBe('Y nói: "Hắn đâu?"');
  });
  it('thay regex có nhóm', () => {
    const ch = chapter([['甲', 'tầng 3 và tầng 12']]);
    const p = replaceProposals(ch, 'edit', { find: 'tầng (\\d+)', replace: 'lầu $1', regex: true, caseSensitive: false, wholeWord: false, keepCase: false, scope: 'all' });
    expect(applyEdits(p[0].before, p[0].edits)).toBe('lầu 3 và lầu 12');
  });
  it('phát hiện sót chữ Hán, tên mất dấu, dấu câu', () => {
    const ch = chapter([
      ['阴阳镯在沈辞秋手上。', 'm Dương Trạc ở trên tay Thâm Từ Thu 手 .'],
      ['他走了。', '“Hắn đi rồi…”'],
      ['妖皇宫也在。孔清没来。', 'Yêu Hoàng cũng ở đó. Chuyện không thành.'],
    ]);
    const { issues, fixes } = lintChapter(ch, 'edit', { names: [['阴阳镯', 'Âm Dương Trạc'], ['沈辞秋', 'Thẩm Từ Thu'], ['妖皇宫', 'Yêu Hoàng Cung'], ['孔清', 'Khổng Thanh']], quoteStyle: 'straight', ellipsis: '...' });
    const types = issues.map((i) => i.type);
    expect(types).toContain('untranslated');
    expect(types.filter((t) => t === 'name_variant')).toHaveLength(2);
    const nameFix = fixes.find((f) => f.rule === 'Sửa tên riêng')!;
    expect(applyEdits(nameFix.before, nameFix.edits)).toBe('Âm Dương Trạc ở trên tay Thẩm Từ Thu 手 .');
    const style = fixes.find((f) => f.seg === 1)!;
    expect(applyEdits(style.before, style.edits)).toBe('"Hắn đi rồi..."');
  });
});

describe('so sánh theo từ', () => {
  it('chỉ ra từ thêm và bớt', () => {
    const d = wordDiff('"Ngươi nghỉ ngơi đi."', '"Huynh nghỉ ngơi đi."');
    expect(d).toEqual([
      { t: '=', x: '"' },
      { t: '-', x: 'Ngươi' },
      { t: '+', x: 'Huynh' },
      { t: '=', x: ' nghỉ ngơi đi."' },
    ]);
    expect(wordDiff('a b', 'a b')).toEqual([{ t: '=', x: 'a b' }]);
  });
});

describe('applyEdits', () => {
  it('từ chối khi văn bản đã đổi', () => {
    expect(applyEdits('abc', [{ s: 0, e: 1, o: 'x', n: 'y' }])).toBeNull();
  });
});
