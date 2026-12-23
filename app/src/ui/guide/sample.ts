// Truyện mẫu để làm thử các tính năng. Nội dung tự viết cho app; bản dịch cố ý còn vài lỗi để có cái mà soát.
import type { AddressRule, Character } from '../../core/types';
import { api, type ProjectPayload } from '../api';
import { enterProject } from '../dialogs';
import { run, useStore } from '../store';

const KEY = 'ts.sample';
const NAME = 'Đêm mưa trấn Thanh Thạch (truyện mẫu)';

const RAW = [
  `第一章 雨夜来客
夜雨落在青石镇的瓦檐上，声音细密如织。
林远推开茶馆的木门，抖了抖伞上的水。
“客官，这么晚了还赶路？”掌柜的老周放下算盘，抬头问道。
“等一个人。”林远坐到窗边，“一壶龙井，两只杯子。”
老周看了他一眼，没有多问，转身去烧水。
窗外的灯笼被风吹得摇晃，街上空无一人。
一炷香之后，门又开了。
苏晴收起伞，径直走到他对面坐下。“你还是来得这么早。”
“是你来晚了。”林远把茶推过去，“图带来了吗？”
苏晴从袖中取出一卷旧纸，铺在桌上。纸上画着一座山，山腰处点了一枚朱砂。
“青云山的藏书楼，三十年前就烧了。”她低声说，“可是有人说，里面的书没有烧。”`,
  `第二章 青云山下
天还没亮，雨已经停了。
林远背着包袱，在镇口的石桥上等苏晴。
“走吧。”苏晴说，“上山要走三个时辰。”
林远抬头看了看远处的山影，他点了点头。`,
  `第三章 旧书楼
山路尽头只剩下一片焦黑的石基。
苏晴蹲下身，拂去石板上的落叶。
“你看，这里有字。”苏晴说。`,
];
// Chương 1 dịch đủ, chương 2 dịch dở, chương 3 để trống.
const DRAFT = [
  `Chương 1: Khách đến đêm mưa
Mưa đêm rơi trên mái ngói trấn Thanh Thạch, tiếng mưa dày như dệt.
Lâm Viễn đẩy cánh cửa gỗ của quán trà, giũ nước trên ô.
"Khách quan, khuya thế này còn đi đường sao?" 掌柜 lão Chu đặt bàn tính xuống, ngẩng đầu hỏi.
"Đợi một người." Lâm Viễn ngồi xuống cạnh cửa sổ, "Một ấm Long Tỉnh, hai cái chén."
Lão Chu nhìn anh một cái, không hỏi thêm, quay đi đun nước.
Đèn lồng ngoài cửa sổ bị gió thổi lắc lư, trên phố không một bóng người.
Một nén nhang sau, cửa lại mở.
Tô Tình thu ô, đi thẳng tới ngồi xuống phía đối diện. "Ngươi vẫn đến sớm như vậy."
"Là ngươi đến muộn." Lâm Viễn đẩy chén trà qua, "Mang bản đồ tới chưa?"
Tô Tình lấy từ trong tay áo ra một cuộn giấy cũ, trải lên bàn. Trên giấy vẽ một ngọn núi, lưng chừng núi chấm một điểm chu sa.
"Tàng thư lâu ở núi Thanh Vân đã cháy từ ba mươi năm trước." Cô thấp giọng nói, "Nhưng có người bảo sách bên trong không cháy."`,
  `Chương 2: Dưới núi Thanh Vân
Trời còn chưa sáng, mưa đã tạnh.
Lâm Viên đeo tay nải, đứng trên cầu đá đầu trấn đợi Tô Tình.
"Đi thôi." Tô Tình nói, "Lên núi phải đi ba canh giờ."
Lâm Viễn ngẩng lên nhìn bóng núi phía xa, cô gật đầu.`,
];
const CHARS: Character[] = [
  { id: 'lam', zh: ['林远'], vi: 'Lâm Viễn', viAlt: [], role: 'chính', third: 'anh', color: '#2f6f8f' },
  { id: 'to', zh: ['苏晴'], vi: 'Tô Tình', viAlt: [], role: 'chính', third: 'cô', color: '#b0432f' },
  { id: 'chu', zh: ['老周'], vi: 'lão Chu', viAlt: [], role: 'phụ', third: '', color: '#5b7a2a' },
];
const RULES: AddressRule[] = [
  { id: 'to-lam', speaker: 'to', listener: 'lam', self: '', other: 'anh', selfFrom: [], otherFrom: ['ngươi'], enabled: true },
  { id: 'lam-to', speaker: 'lam', listener: 'to', self: '', other: 'em', selfFrom: [], otherFrom: ['ngươi'], enabled: true },
];

const files = (texts: string[]) => texts.map((t, i) => ({ name: `chuong_${String(i + 1).padStart(3, '0')}.txt`, data: new TextEncoder().encode(t) }));

/** Mở truyện mẫu; chưa có (hoặc đã xoá) thì dựng mới. Trả về false nếu không mở được. */
export async function openSample(): Promise<boolean> {
  const known = localStorage.getItem(KEY);
  if (known && useStore.getState().app?.projects.some((p) => p.id === known)) {
    if (useStore.getState().proj?.dir === known) return true;
    const p = await run(() => api.open(known));
    if (p) await enterProject(p);
    return !!p;
  }
  const p = await run<ProjectPayload>(async () => {
    const made = await api.create(NAME);
    await api.importRaw(files(RAW), 'file');
    const draft = made.project.layers.find((l) => l.role === 'tho')?.id ?? made.project.settings.targetLayer;
    await api.saveProjectSettings({ settings: { targetLayer: draft } });
    await api.importLayer(files(DRAFT), draft);
    await api.saveChars(CHARS);
    await api.saveAddress(RULES);
    for (const c of CHARS) await api.setDict('names', c.zh[0], c.vi);
    localStorage.setItem(KEY, made.dir);
    return api.project();
  });
  if (p) await enterProject(p);
  return !!p;
}
