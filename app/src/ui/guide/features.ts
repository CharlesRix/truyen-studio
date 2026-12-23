// Nội dung hướng dẫn từng tính năng. Dùng chung cho ngăn Hướng dẫn trong app và mục "Tính năng" của README
// (chạy `npm run huong-dan` sau khi sửa file này để cập nhật README).
import type { DialogName, SettingsTab, WorkspaceId } from '../store';

/** Việc app tự làm để đưa người dùng tới đúng chỗ. */
export interface Act {
  library?: true;
  ws?: WorkspaceId;
  /** id khung công cụ trong TOOLS. */
  panel?: string;
  sidebar?: true;
  dialog?: Exclude<DialogName, null | 'welcome'>;
  tab?: SettingsTab;
}
export interface Step {
  /** Chữ trong **…** là nhãn nút hoặc phím trên màn hình. */
  text: string;
  /** Chỗ cần khoanh trên màn hình; nhiều selector thì lấy cái đầu tiên đang hiện. */
  at?: string[];
  /** Mở chỗ khác trước khi khoanh; bỏ trống thì ở yên chỗ của bước trước. */
  go?: Act;
}
export interface Feature {
  id: string;
  title: string;
  what: string;
  /** Cần có truyện với ít nhất một chương mới làm thử được. */
  needsChapter: boolean;
  go: Act;
  steps: Step[];
  /** component của khung ứng với tính năng này, để nút "?" trên khung mở đúng mục. */
  pane?: string;
}
export interface FeatureGroup {
  title: string;
  items: Feature[];
}

export const GUIDE: FeatureGroup[] = [
  {
    title: 'Bắt đầu',
    items: [
      {
        id: 'tao-truyen',
        title: 'Tạo truyện từ file raw',
        what: 'Thả file truyện tiếng Trung, Anh hoặc Hàn vào là có ngay một truyện đã tách chương, sẵn sàng để dịch.',
        needsChapter: false,
        go: { library: true },
        steps: [
          { text: 'Mở **Tủ truyện** ở đầu thanh dọc bên trái.', at: ['.rail-home'] },
          { text: 'Thả file .txt, .docx, .doc, .md, cả thư mục hoặc file .zip vào ô thả file. Một file chứa cả truyện được tự tách theo dòng tiêu đề: “第…章”, “Chapter…” hay “…화”.', at: ['.lib-side .drop'] },
          { text: 'App tự nhận ngôn ngữ gốc và báo lại nếu là tiếng Anh hoặc tiếng Hàn. Nhận sai thì đổi ở **Cài đặt → Truyện này → Ngôn ngữ gốc**.', at: ['.lib-side .drop'] },
          { text: 'Muốn đặt tên trước thì gõ tên truyện rồi bấm **Tạo**, sau đó nhập file.', at: ['.lib-new'] },
          { text: 'Mỗi truyện là một cuốn sách trên kệ. Bấm vào bìa để mở.', at: ['.shelf .book', '.shelf'] },
        ],
      },
      {
        id: 'nhap',
        title: 'Nhập thêm chương và bản dịch có sẵn',
        what: 'Thêm raw vào truyện đang mở, đưa bản dịch cũ vào một lớp, hoặc tạo nền dịch máy để sửa.',
        needsChapter: true,
        go: { dialog: 'import' },
        steps: [
          { text: 'Bấm **Nhập** trên thanh dọc. Mục 1 nhận thêm file raw.', at: ['.modal-body > :nth-child(1 of .drop)'] },
          { text: 'Mục 2 nhận bản dịch có sẵn: chọn lớp, rồi thả thư mục hoặc .zip, mỗi file một chương như chuong_012.txt. Đoạn được tự căn với raw.', at: ['.modal-body > :nth-child(2 of .drop)'] },
          { text: 'Mục 3 điền sẵn bản dịch máy vào những chương còn trống, để bạn có nền mà sửa. Truyện Trung dùng VietPhrase; truyện Anh, Hàn dùng từ điển nên bản nháp thô hơn, chủ yếu để đọc hiểu.', at: ['[data-guide="fill-vp"]'] },
        ],
      },
      {
        id: 'chuong',
        title: 'Danh sách chương',
        what: 'Tìm chương, xem tiến độ, đổi tên hoặc xoá chương.',
        needsChapter: true,
        pane: 'chapters',
        go: { ws: 'dich', sidebar: true },
        steps: [
          { text: 'Ở danh sách chương, gõ tên, số chương, hoặc một khoảng như 12-40 để lọc. Ô bên cạnh lọc chương chưa dịch hoặc chưa duyệt xong.', at: ['.side .panel-bar'] },
          { text: 'Bấm vào chương để mở. Bấm chuột phải để đổi tên hoặc xoá.', at: ['.side .ch.cur', '.side .list'] },
          { text: 'Thanh đáy có nút chương trước, chương sau và thanh kéo tới đoạn. Phím tắt: **Ctrl+Alt+←** và **Ctrl+Alt+→**.', at: ['.deck'], go: { ws: 'dich' } },
        ],
      },
      {
        id: 'khung',
        title: 'Không gian làm việc và khung',
        what: 'Bốn cách bày bàn làm việc cho bốn việc khác nhau; mỗi cách tự nhớ bố cục riêng theo từng truyện.',
        needsChapter: true,
        go: { ws: 'dich' },
        steps: [
          { text: 'Chuyển giữa **Dịch**, **Đối chiếu**, **Soát** và **Từ vựng** trên thanh dọc, hoặc bấm **Alt+1** đến **Alt+4**.', at: ['[data-guide="workspaces"]'] },
          { text: 'Nút **Khung** mở thêm công cụ hoặc lớp văn bản. Kéo tên khung để xếp cạnh nhau. Lỡ tay thì chọn **Đặt lại bố cục không gian này**.', at: ['[data-guide="windows"]'] },
          { text: 'Ba nút ở góc khung: xem hướng dẫn, phóng to, tách ra cửa sổ riêng.', at: ['.hdr-actions'] },
          { text: '**Ctrl+K** mở bảng lệnh: gõ không dấu để tìm chương, khung hay thao tác bất kỳ.', at: ['.cmd'] },
        ],
      },
    ],
  },
  {
    title: 'Dịch',
    items: [
      {
        id: 'dong-dich',
        title: 'Dịch theo từng đoạn',
        what: 'Khung Dòng dịch xếp bản gốc, bản máy và bản của bạn ngay dưới nhau trong một thẻ, mỗi đoạn một thẻ.',
        needsChapter: true,
        pane: 'flow',
        go: { ws: 'dich', panel: 'flow' },
        steps: [
          { text: 'Bấm tên lớp để ẩn hoặc hiện lớp đó trong thẻ: bản gốc, Hán Việt, bản máy, bản dịch. Truyện tiếng Anh không có lớp Hán Việt.', at: ['.flow-bar .toggles'] },
          { text: 'Ô **Ghi vào** chọn lớp nhận bản dịch. Mọi công cụ hiệu đính cũng sửa trên lớp này.', at: ['.flow-bar .inline-pick'] },
          { text: 'Bấm vào dòng bản dịch để sửa. **Ctrl+Enter** lưu và sang đoạn kế, **Ctrl+S** lưu, **Esc** bỏ phần vừa gõ.', at: ['.card.active .ln-target', '.card .ln-target'] },
          { text: 'Rê chuột vào thẻ để hiện các nút: đổi trạng thái duyệt, ghi chú, đánh dấu, gộp với đoạn trên.', at: ['.card.active', '.card'] },
        ],
      },
      {
        id: 'doi-chieu',
        title: 'Đối chiếu các lớp',
        what: 'Đặt raw, Hán Việt, bản máy và các bản dịch cạnh nhau, cuộn cùng nhau, tô chỗ khác biệt.',
        needsChapter: true,
        pane: 'text',
        go: { ws: 'doichieu' },
        steps: [
          { text: 'Bấm **Đối chiếu** trên thanh dọc. Cuộn một khung thì các khung kia chạy theo.', at: ['.dock'] },
          { text: 'Ở khung bản dịch, chọn **So với…** để tô khác biệt: xanh là phần có ở lớp này, đỏ gạch là phần chỉ có ở lớp kia.', at: ['.pane-bar select'] },
          { text: '**Lấy nội dung từ…** chép nội dung chương này từ một lớp khác sang.', at: ['.pane-bar select + select'] },
        ],
      },
      {
        id: 'dich-nhanh',
        title: 'Dịch nhanh',
        what: 'Dán một đoạn tiếng Trung, Anh hoặc Hàn bất kỳ, xem bản máy và phiên âm ngay, không cần tạo chương.',
        needsChapter: true,
        pane: 'quick',
        go: { ws: 'dich', panel: 'quick' },
        steps: [
          { text: 'Dán văn bản vào khung **Dịch nhanh**. App tự nhận ngôn ngữ, bản dịch hiện bên cạnh sau một nhịp.', at: ['.quick textarea'] },
          { text: 'Đổi giữa một nghĩa, mọi nghĩa và phiên âm, rồi bấm **Chép kết quả**.', at: ['.quick .panel-bar'] },
        ],
      },
      {
        id: 'nguoi-noi',
        title: 'Nhãn người nói',
        what: 'App đoán ai nói với ai ở mỗi câu thoại, làm căn cứ để sửa xưng hô.',
        needsChapter: true,
        go: { ws: 'dich', panel: 'flow' },
        steps: [
          { text: 'Bật hoặc tắt nhãn bằng nút **Người nói** ở thanh đáy.', at: ['[data-guide="speakers"]'] },
          { text: 'Nhãn nằm trước câu thoại ở dòng bản gốc. Bấm vào để chọn lại người nói và người nghe nếu app đoán sai.', at: ['.card .chipwrap', '.card .ln-raw'] },
          { text: 'Phải khai báo nhân vật ở khung **Nhân vật & xưng hô** trước thì nhãn mới có tên.', at: ['[data-guide="chars"] .tbl-wrap'], go: { ws: 'tuvung', panel: 'chars' } },
        ],
      },
    ],
  },
  {
    title: 'Tra cứu và từ vựng',
    items: [
      {
        id: 'tra-cuu',
        title: 'Tra cứu',
        what: 'Xem nghĩa của từ trong mọi từ điển đang bật, rồi thêm ngay vào từ điển của truyện.',
        needsChapter: true,
        pane: 'lookup',
        go: { ws: 'dich', panel: 'lookup' },
        steps: [
          { text: 'Bấm vào một từ ở dòng bản gốc, hoặc bôi đen cả cụm. Cũng có thể gõ thẳng vào ô tra. Từ tiếng Anh, tiếng Hàn đã chia được đưa về nguyên dạng: drew → draw, 열었다 → 열다.', at: ['.card.active .ln-raw', '.card .ln-raw'] },
          { text: 'Nghĩa hiện ở khung **Tra cứu**. Bấm vào một nghĩa để chọn, rồi bấm **+ Name** cho tên riêng hoặc **+ VietPhrase** (truyện Anh, Hàn: **+ Cụm từ**) cho từ thường.', at: ['.lookup .lk-add', '.lookup'] },
          { text: '**＋ Sổ tay** lưu kèm ghi chú và chỗ đang đọc. **Hỏi AI** giải thích theo ngữ cảnh, cần kết nối AI trước.', at: ['.lookup .lk-add', '.lookup'] },
        ],
      },
      {
        id: 'ten-rieng',
        title: 'Từ điển truyện',
        what: 'Tên riêng và cụm từ (VietPhrase) của riêng truyện này; tên riêng luôn thắng mọi từ điển khác khi dịch.',
        needsChapter: true,
        pane: 'dict',
        go: { ws: 'tuvung', panel: 'dict' },
        steps: [
          { text: 'Ở khung **Từ điển truyện**, gõ cụm gốc và cách dịch rồi bấm **Thêm**. Bản dịch máy đổi theo ngay.', at: ['[data-guide="dict"] .add-row'] },
          { text: '**Gợi ý tên** quét cả truyện, tìm các cụm có vẻ là tên người mà chưa có trong từ điển.', at: ['[data-guide="dict"] .tabs button:nth-child(3)'] },
        ],
      },
      {
        id: 'nhan-vat',
        title: 'Nhân vật và xưng hô',
        what: 'Khai báo nhân vật, đại từ ngôi ba và ai gọi ai là gì. Đây là căn cứ để sửa xưng hô hàng loạt.',
        needsChapter: true,
        pane: 'chars',
        go: { ws: 'tuvung', panel: 'chars' },
        steps: [
          { text: 'Ở khung **Nhân vật & xưng hô**, mỗi nhân vật một dòng: tên Việt, tên trong raw, cách gọi khác, và **Ngôi ba** (y, hắn, anh…).', at: ['[data-guide="chars"] .tbl-wrap'] },
          { text: 'Thêm quy tắc có hướng: người nói, người nghe, gọi đối phương là gì, từ nào cần đổi, áp dụng từ chương nào.', at: ['[data-guide="chars"] .rule-card', '[data-guide="add-rule"]'] },
          { text: 'Bấm **Lưu**. Bảng này chưa sửa gì trong bản dịch; việc sửa làm ở **Sửa xưng hô và ngôi ba hàng loạt**.', at: ['[data-guide="chars"] .panel-bar .btn.primary'] },
        ],
      },
      {
        id: 'so-tay',
        title: 'Sổ tay',
        what: 'Từ điển cá nhân: một từ nghĩa là gì, dịch thế nào, nhắc tới ở chương nào. Lưu riêng cho truyện hoặc dùng chung.',
        needsChapter: true,
        pane: 'notes',
        go: { ws: 'tuvung', panel: 'notes' },
        steps: [
          { text: 'Ở khung **Sổ tay**, bấm **＋ Thêm**, hoặc bấm **＋ Sổ tay** ở khung Tra cứu để điền sẵn từ đang tra.', at: ['[data-guide="notes"] .btn.primary'] },
          { text: 'Tìm bằng từ khoá. Gõ “ch 59” để xem mục nhắc tới ở chương 59, “#thẻ” để lọc theo thẻ.', at: ['[data-guide="notes"] .panel-bar'] },
          { text: 'Xuất hoặc nhập Excel, CSV, JSON ở hàng dưới ô tìm. JSON giữ đủ mọi thông tin để nhập lại.', at: ['[data-guide="notes"] .panel-bar + .panel-bar'] },
        ],
      },
      {
        id: 'nhap-bang',
        title: 'Nhập bảng từ Excel',
        what: 'Đưa cả bảng tên riêng, nhân vật, xưng hô hay sổ tay từ Excel, CSV hoặc Google Sheets vào truyện.',
        needsChapter: true,
        go: { dialog: 'tables' },
        steps: [
          { text: 'Bấm **Nhập bảng…** ở khung **Từ điển truyện** hoặc **Nhân vật & xưng hô**, rồi thả file .xlsx, .csv hoặc .tsv. App tự đoán loại bảng và cột.', at: ['.modal .drop'] },
          { text: 'Hoặc chép các ô trong bảng tính rồi dán thẳng vào ô bên dưới.', at: ['.modal textarea'] },
          { text: 'Chưa có bảng? Tải file mẫu đúng cột về điền. Trước khi áp dụng luôn có bước xem trước.', at: ['[data-guide="table-template"]'] },
        ],
      },
    ],
  },
  {
    title: 'Hiệu đính',
    items: [
      {
        id: 'xung-ho',
        title: 'Sửa xưng hô và ngôi ba hàng loạt',
        what: 'App đề xuất, bạn tick chọn rồi mới áp dụng. Không thao tác nào tự sửa bản dịch.',
        needsChapter: true,
        pane: 'review',
        go: { ws: 'soat', panel: 'review' },
        steps: [
          { text: 'Ở khung **Duyệt thay đổi**, chọn **Xưng hô** để sửa lời thoại, hoặc **Ngôi ba** để sửa lời kể. Cần khai báo nhân vật trước.', at: ['.review .tabs'] },
          { text: 'Chọn phạm vi chương rồi bấm **Tạo đề xuất**.', at: ['.review .panel-bar'] },
          { text: 'Xem từng mục: chữ gạch là bản cũ, chữ xanh là bản mới. Tick mục đồng ý rồi bấm **Áp dụng**.', at: ['.review .prop', '.review .scroll'] },
          { text: 'Đổi ý thì bấm **Hoàn tác** ở đầu trang để quay về trước bất kỳ lần áp dụng nào còn trong danh sách.', at: ['[data-guide="undo"]'] },
        ],
      },
      {
        id: 'tim-thay',
        title: 'Tìm và thay',
        what: 'Tìm trên mọi lớp; thay có điều kiện: chỉ lời thoại, chỉ lời kể, chỉ khi một người nói với một người khác.',
        needsChapter: true,
        go: { ws: 'soat', panel: 'review' },
        steps: [
          { text: 'Ở khung **Duyệt thay đổi**, chọn **Tìm / thay**.', at: ['.review .tabs button:nth-child(3)'] },
          { text: 'Gõ chữ cần tìm và chữ thay. **Chỉ tìm** liệt kê kết quả mà không sửa gì.', at: ['.review .form', '.review .tabs button:nth-child(3)'] },
          { text: 'Bấm **Tạo đề xuất**, tick những chỗ muốn thay rồi bấm **Áp dụng**.', at: ['.review .panel-bar .btn.primary'] },
        ],
      },
      {
        id: 'soat-loi',
        title: 'Soát lỗi',
        what: 'Dò sót chữ gốc, đoạn trống, độ dài bất thường, tên viết sai, lệch số liệu, ký tự lạ.',
        needsChapter: true,
        pane: 'issues',
        go: { ws: 'soat', panel: 'issues' },
        steps: [
          { text: 'Ở khung **Vấn đề**, chọn phạm vi chương rồi bấm **Soát lỗi**. Tick thêm hoặc bớt loại lỗi ở hàng dưới.', at: ['[data-guide="issues"] .panel-bar'] },
          { text: 'Bấm vào một lỗi để nhảy tới đúng đoạn.', at: ['[data-guide="issues"] .issue', '[data-guide="issues"] .scroll', '[data-guide="issues"]'] },
          { text: 'Lỗi dấu câu và tên mất dấu sửa được cả loạt ở **Sửa lỗi tự động** trong khung **Duyệt thay đổi**.', at: ['.review .tabs button:nth-child(4)'], go: { ws: 'soat', panel: 'review' } },
        ],
      },
    ],
  },
  {
    title: 'Xuất, sao lưu và cài đặt',
    items: [
      {
        id: 'xuat',
        title: 'Xuất file',
        what: 'Xuất Word, HTML, Excel, TXT, Markdown: bản song song nhiều cột hoặc bản đọc liền mạch.',
        needsChapter: true,
        go: { dialog: 'export' },
        steps: [
          { text: 'Bấm **Xuất** trên thanh dọc, chọn định dạng và khoảng chương.', at: ['.modal-body > .grid2'] },
          { text: 'Tick các lớp muốn xuất; mũi tên đổi thứ tự cột.', at: ['.modal .layer-pick'] },
          { text: 'Bấm **Xuất và tải xuống**.', at: ['.modal .row.end .btn.primary'] },
        ],
      },
      {
        id: 'sao-luu',
        title: 'Sao lưu và chuyển máy',
        what: 'Truyện chỉ nằm trong máy bạn, không có bản nào trên mạng. Hãy tải gói .qtpkg định kỳ.',
        needsChapter: true,
        go: { library: true },
        steps: [
          { text: 'Dưới mỗi bìa truyện có nút tải gói sao lưu **.qtpkg**. Gói chứa mọi chương, lớp dịch, nhân vật và từ điển của truyện.', at: ['.shelf .book-meta'] },
          { text: 'Sang máy khác, thả file .qtpkg vào ô thả file ở **Tủ truyện** để mở lại nguyên truyện.', at: ['.lib-side .drop'] },
          { text: 'Sổ tay dùng chung không nằm trong gói; tải riêng ở **Cài đặt → Lưu trữ**. Nên bấm thêm **Yêu cầu giữ dữ liệu lâu dài** nếu có.', at: ['[data-guide="notebook-backup"]'], go: { dialog: 'settings', tab: 'storage' } },
        ],
      },
      {
        id: 'tu-dien-goc',
        title: 'Nạp thêm từ điển',
        what: 'Dùng thêm file từ điển Quick Translator của bạn, hoặc tắt bớt file trong bộ gốc.',
        needsChapter: false,
        go: { dialog: 'settings', tab: 'dict' },
        steps: [
          { text: 'Mở **Cài đặt → Từ điển** rồi thả file .txt hoặc .zip vào ô thả file. Tên file quyết định cách dùng, ví dụ VietPhrase*.txt, Names*.txt, LacViet*.txt; với truyện Anh là EnViet*.txt, truyện Hàn là KoViet*.txt.', at: ['.modal .drop'] },
          { text: 'File của bạn được ưu tiên hơn bộ gốc. Bấm **tắt** để bỏ qua một file gốc.', at: ['.modal .tbl'] },
        ],
      },
      {
        id: 'ai',
        title: 'Kết nối AI (không bắt buộc)',
        what: 'AI chỉ dùng để giải nghĩa từ khó và phân tích người nói. Mọi tính năng khác chạy không cần AI.',
        needsChapter: false,
        go: { dialog: 'settings', tab: 'ai' },
        steps: [
          { text: 'Mở **Cài đặt → Kết nối AI**. Bản exe đăng nhập ngay tại đó bằng nút bấm. Bản web dùng nhờ bản exe đang mở trên cùng máy.', at: ['.modal .conn-card', '.modal .conn-state'] },
          { text: 'Hoặc mở phần **Nhập tay địa chỉ và khoá** để dùng khoá API chính thức của bạn.', at: ['.modal .adv summary'] },
          { text: 'Đăng nhập tài khoản thuê bao qua proxy có thể trái điều khoản của nhà cung cấp. Khoá API chính thức thì không vướng.', at: ['.modal .conn-state'] },
        ],
      },
    ],
  },
];

export const FEATURES: Feature[] = GUIDE.flatMap((g) => g.items);
export const featureById = (id: string | null | undefined) => FEATURES.find((f) => f.id === id);
/** Mục hướng dẫn ứng với một khung (theo component của dockview). */
export const featureOfPane = (component: string | undefined) => FEATURES.find((f) => f.pane && f.pane === component);
