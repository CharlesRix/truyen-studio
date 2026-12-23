# Truyện Studio

Công cụ dịch truyện Trung, Anh, Hàn → Việt kiểu Quick Translator, kèm bộ hiệu đính hàng loạt (xưng hô theo cặp nhân vật, đại từ ngôi ba, tìm/thay, soát lỗi), sổ tay cá nhân và AI phụ trợ.

Phiên bản hiện tại: **0.3.0**. Có hai dạng chạy cùng một mã nguồn:

| Dạng | File | Ghi chú |
|---|---|---|
| Web tĩnh (portable) | `dist/web/` hoặc `release/truyen-studio-web.zip` | Chép lên bất kỳ host tĩnh nào là chạy, không cần máy chủ riêng |
| Windows exe | `release/TruyenStudio-0.3.0.exe` | Cùng giao diện, thêm phần đăng nhập tài khoản AI bằng nút bấm |

---

## 1. Bắt đầu nhanh

### Dùng bản exe

1. Đóng bản 0.1.0 nếu đang mở (hai bản dùng chung khoá "chỉ một cửa sổ", mở bản mới khi bản cũ còn chạy chỉ làm bật lại cửa sổ cũ).
2. Chạy `release/TruyenStudio-0.3.0.exe`.
3. Thả file raw `.txt` hoặc gói `.qtpkg` vào ô thả file ở trang **Tủ truyện**. Chưa có file thì bấm **Mở truyện mẫu**.

### Hướng dẫn ngay trong app

Bấm **Hướng dẫn** trên thanh dọc (hoặc `F1`) để xem cách dùng từng tính năng. Nút **Làm thử từng bước** mở đúng chỗ và khoanh lại nơi cần bấm; chưa có truyện thì app mở truyện mẫu. Nút **?** ở góc mỗi khung và mỗi ngăn mở đúng mục của khung đó. Cuối ngăn có nút báo lỗi, đề xuất và hỏi cách dùng; các nút này mở trang issue trên GitHub, app không tự gửi gì.

### Dùng bản web trên máy

```bash
npm run serve
```

Mở `http://localhost:5174`. Đổi cổng: `node scripts/serve.mjs --port 8080`.

### Đưa lên trang web

Chép toàn bộ nội dung `dist/web/` (hoặc giải nén `release/truyen-studio-web.zip`) vào host tĩnh. Xem mục 9.

---

## 2. Dữ liệu nằm ở đâu

Không có máy chủ. Mọi thứ nằm trong trình duyệt của người dùng (IndexedDB, tên cơ sở dữ liệu `truyen-studio`):

- **Truyện**: mỗi chương là một bản ghi riêng, chỉ nạp khi mở.
- **Sổ tay chung** và **cài đặt** (kết nối AI, từ điển tắt/bật): dùng cho mọi truyện.
- **Từ điển tự nạp thêm**: lưu chung cho mọi truyện.

Hệ quả cần nhớ:

- Dữ liệu **không đồng bộ** giữa các máy hay các trình duyệt. Chuyển máy bằng file `.qtpkg` và file xuất sổ tay.
- Xoá dữ liệu trình duyệt của trang là mất truyện. Hãy **sao lưu định kỳ** (mục 8).
- Bản exe cũng lưu theo cách này (trong thư mục dữ liệu của app), không còn dùng thư mục `.qtp` như bản 0.1.0.
- Vào **Cài đặt → Lưu trữ** để xem dung lượng đang dùng và xin trình duyệt giữ dữ liệu lâu dài.
- Mở cùng một truyện ở hai tab sẽ có cảnh báo; chỉ nên sửa ở một tab.

---

## 3. Nhập truyện

Ở trang **Tủ truyện** hoặc nút **Nhập** trên thanh dọc: kéo thả, hoặc bấm *Chọn file… / Chọn thư mục…*

| Thả vào | Kết quả |
|---|---|
| Một file `.txt` chứa cả truyện | Tự tách chương theo dòng tiêu đề: `第…章`, `Chapter …`, `…화` / `제…장`, Prologue, 프롤로그… |
| Nhiều file / một thư mục / file `.zip` | Mỗi file một chương, số chương lấy từ tên file (`chuong_012.txt`) |
| File `.qtpkg` | Mở lại nguyên một truyện đã sao lưu |
| `.docx`, `.doc`, `.md` | Lấy phần văn bản thuần |

- Bảng mã tự nhận: UTF-8, UTF-16, GB18030, Big5, EUC-KR, Windows-1258.
- Thả file vào Tủ truyện: app tự tạo truyện mới theo tên file rồi nhập luôn.

### Truyện tiếng Anh và tiếng Hàn

App tự nhận ngôn ngữ khi nhập raw lần đầu. Muốn chọn trước thì dùng ô *Ngôn ngữ* trong hộp **Nhập**; nhận sai thì đổi ở **Cài đặt → Truyện này → Ngôn ngữ gốc**, các lớp tính tự động đổi theo.

| | Trung | Anh | Hàn |
|---|---|---|---|
| Bản máy | VietPhrase, Names, luật nhân | Từ điển Anh–Việt + luật sắp lại trật tự từ | Từ điển Hàn–Việt + luật tách trợ từ, đuôi câu và sắp lại trật tự từ |
| Lớp phiên âm | Hán Việt từng chữ | không có | Hán Việt cho từ gốc Hán, phiên âm Latin cho từ còn lại |
| Tra cứu | theo cụm dài nhất | đưa từ đã chia về nguyên dạng (`drew` → `draw`) | bỏ trợ từ, đưa động từ về nguyên dạng (`열었다` → `열다`) |
| Tên riêng chưa khai báo | phiên âm Hán Việt | giữ nguyên | phiên âm Latin (`김도현` → Kim Dohyeon) |

Bản máy tiếng Anh và tiếng Hàn ghép nghĩa theo từ điển nên **thô hơn VietPhrase**: đủ để đọc hiểu và làm nền hiệu đính, chưa phải bản dịch đăng được. Từ nhiều nghĩa, thành ngữ và câu dài nhiều mệnh đề hay sai; khai báo tên riêng và cụm từ của truyện giúp cải thiện rõ nhất. Đại từ được chọn mặc định (he → hắn, she → nàng, you → bạn), sửa hàng loạt ở mục 5.

File tiếng Anh xuống dòng cứng giữa câu (kiểu Project Gutenberg) được nối lại thành đoạn khi nhập.

### Nhập bản dịch có sẵn thành một lớp

Trong hộp **Nhập**, phần *bản dịch*: chọn lớp đích rồi thả thư mục hoặc `.zip` (mỗi file một chương, ghép theo số trong tên file), hoặc thả đúng một file để nhập vào chương đang mở. Đoạn được tự căn với raw (gộp 2:1, 3:1, tách 1:2); dòng của bản gốc lẫn trong bản dịch được lọc bỏ. Thao tác này hoàn tác được.

### Truyện rất dài

- Danh sách chương chỉ vẽ các dòng đang thấy; lọc theo khoảng bằng cách gõ `12-40`.
- Trên 600 chương, ô chọn chương ở thanh đáy đổi thành ô gõ số rồi Enter.
- Chuột phải vào một chương để đổi tên hoặc xoá.
- Đã thử với file 3.000 chương (12 MB): nhập khoảng 1 giây, mở chương 2999 mất 52 ms.

---

## 4. Giao diện

| Vùng | Có gì |
|---|---|
| Thanh dọc bên trái | Tủ truyện, bốn không gian làm việc, ẩn/hiện danh sách chương, Nhập, Xuất, Hướng dẫn, sáng/tối, Cài đặt |
| Đầu trang | Chương đang mở, ô lệnh `Ctrl+K`, Hoàn tác, Khung (mở thêm khung, đặt lại bố cục), Kết nối AI |
| Thanh đáy | Chuyển chương, kéo tới đoạn, tiến độ duyệt, nhãn người nói, cỡ chữ |

Bốn **không gian làm việc**, mỗi cái tự nhớ bố cục khung riêng theo từng truyện:

| Không gian | Bố cục sẵn |
|---|---|
| Dịch | *Dòng dịch* (mỗi đoạn một thẻ: bản gốc, bản máy, bản dịch xếp ngay dưới nhau) + Tra cứu |
| Đối chiếu | Các lớp đặt cạnh nhau, cuộn đồng bộ |
| Soát | Duyệt thay đổi, Vấn đề, Dòng dịch |
| Từ vựng | Nhân vật & xưng hô, Từ điển truyện, Sổ tay |

Trong *Dòng dịch*, bấm tên lớp ở trên cùng để ẩn/hiện lớp đó trong thẻ; ô **Ghi vào** chọn lớp nhận bản dịch.

Các khung kéo thả, chia ngang/dọc, tách thành cửa sổ riêng được:

| Khung | Dùng để |
|---|---|
| Dòng dịch | Dịch và hiệu đính theo từng đoạn; bấm vào ô bản dịch để sửa |
| Chương | Danh sách chương, lọc, đổi tên, xoá |
| Trung / Anh / Hàn | Văn bản gốc; bật **Người nói** để hiện nhãn người nói → người nghe |
| Hán Việt | Phiên âm từng chữ; truyện Hàn thêm phiên âm Latin, truyện Anh không có khung này |
| VietPhrase / VietPhrase một nghĩa (truyện Anh, Hàn: Theo từ điển) | Dịch máy kiểu QT, đủ nghĩa `[a/b]` hoặc một nghĩa |
| Dịch thô, Hiệu đính, các lớp khác | Bản dịch của bạn; bấm đúp vào đoạn để sửa |
| Tra cứu | Nghĩa của cụm đang bôi, mục sổ tay liên quan, hỏi AI |
| Nhân vật & xưng hô | Bảng nhân vật, đại từ ngôi ba, bảng xưng hô có hướng |
| Sổ tay | Từ điển cá nhân (mục 6) |
| Từ điển truyện | Names / VietPhrase riêng của truyện, gợi ý tên chưa có |
| Duyệt thay đổi | Mọi đề xuất sửa hàng loạt; tick rồi mới áp dụng |
| Vấn đề | Kết quả soát lỗi, bấm để nhảy tới đoạn |
| Dịch nhanh | Dán tiếng Trung, Anh hoặc Hàn, xem bản máy và phiên âm ngay; ngôn ngữ được tự nhận |

### Phím tắt

| Phím | Tác dụng |
|---|---|
| `Ctrl+K` | Bảng lệnh: tìm chương, không gian, khung, thao tác (gõ không dấu được) |
| `F1` | Mở Hướng dẫn |
| `Alt+1` … `Alt+4` | Chuyển không gian Dịch / Đối chiếu / Soát / Từ vựng |
| `Alt+↓` / `Alt+↑` | Đoạn kế / đoạn trước |
| `Ctrl+Alt+→` / `Ctrl+Alt+←` | Chương sau / chương trước |
| `Ctrl+S` (đang sửa đoạn) | Lưu |
| `Ctrl+Enter` (đang sửa đoạn) | Lưu và sang đoạn kế |
| `Esc` (đang sửa đoạn) | Bỏ sửa |
| `F5`, `F12` (bản exe) | Tải lại, mở công cụ gỡ lỗi |

---

## 5. Hiệu đính hàng loạt

Nguyên tắc: **không thao tác nào tự sửa văn bản**. Mọi đề xuất đổ về khung *Duyệt thay đổi*, bạn xem raw + trước/sau, tick từng mục hoặc cả nhóm, rồi áp dụng. Mỗi lần áp dụng tạo một bản chụp để **Hoàn tác** (giữ 40 lần gần nhất).

- **Xưng hô theo cặp nhân vật**: khai báo ở *Nhân vật & xưng hô* (người nói → người nghe, tự xưng, gọi đối phương, phạm vi chương). Ví dụ Tạ Linh gọi Thẩm Từ Thu là "huynh": thoại Tạ → Thẩm có "ngươi" sẽ được đề xuất đổi. Mục đánh dấu "giữ nguyên" được nhớ, không đề xuất lại.
- **Đại từ ngôi ba cố định**: gán "y", "hắn"… cho từng nhân vật; app đề xuất sửa các chỗ lệch trong lời kể.
- **Tìm/thay nâng cao**: regex, ranh giới từ tiếng Việt, giữ hoa/thường, giới hạn theo chương, theo lớp, chỉ trong thoại hoặc chỉ lời kể.
- **Soát lỗi**: sót chữ gốc, lệch số đoạn/ngoặc kép, tên không thống nhất, tên mất dấu, lệch số liệu, đoạn ngắn bất thường, lọt mã.
- **Tìm kiếm toàn truyện** trên mọi lớp.

---

## 6. Sổ tay (từ điển cá nhân)

Mỗi mục gồm: từ gốc, âm Hán Việt, cách dịch/giữ nguyên, nghĩa, ghi chú, loại (nhân vật, địa danh, thuật ngữ…), thẻ, và danh sách **chương có nhắc tới**.

- **Thêm**: bôi chữ trong khung Trung → *＋ Sổ tay*, hoặc nút thêm trong khung Sổ tay, hoặc từ khung Tra cứu.
- **Phạm vi lưu** (chọn cho từng mục, đổi lại được):
  - *Truyện này* — đi theo file `.qtpkg` của truyện.
  - *Mọi truyện* — lưu chung, truyện nào cũng thấy.
- **Tìm lại**: gõ từ khoá, `ch 59` (mục nhắc tới ở chương 59), `#thẻ`; lọc theo phạm vi và loại.
- **Tìm trong truyện**: quét toàn bộ chương xem mục xuất hiện ở đâu, bấm để nhảy tới; có nút ghi các chương tìm thấy vào mục.
- **Dùng làm từ điển dịch**: đặt mục là *Name* hoặc *VietPhrase* để engine dùng luôn khi dịch máy (mục của truyện ưu tiên hơn mục chung).
- **Xuất**: XLSX, CSV, JSON (đầy đủ, nhập lại không mất gì), Markdown, txt định dạng QT.
- **Nhập**: XLSX, CSV, JSON.

---

## 7. Nhập/xuất bảng tên, nhân vật bằng Excel/CSV

Nút **Nhập bảng…** ở khung *Nhân vật & xưng hô* và *Từ điển truyện*.

1. Thả file `.xlsx` / `.csv` / `.tsv`, hoặc dán thẳng từ Excel.
2. App đoán loại bảng (nhân vật, xưng hô, Names, VietPhrase, sổ tay) và cột nào là gì; sửa lại được nếu đoán sai.
3. Chọn cách ghép: *gộp* (cập nhật mục trùng), *chỉ thêm mới*, hoặc *thay toàn bộ*.
4. Xem trước số mục mới / cập nhật / giữ nguyên, rồi mới bấm áp dụng.

Có nút tải **file mẫu** đúng cột để điền. Nút **Xuất** tạo file Excel của bảng hiện tại để sửa bên ngoài rồi nhập lại.

---

## 8. Xuất và sao lưu

Nút **Xuất**: chọn chương và lớp.

| Định dạng | Nội dung |
|---|---|
| DOCX | Bảng song song theo đoạn hoặc bản hiệu đính sạch, kèm phụ lục chú thích |
| HTML | Một file tự chứa, bật/tắt cột |
| XLSX | Mỗi đoạn một dòng, mỗi lớp một cột; sheet nhân vật, xưng hô, sổ tay |
| TXT / Markdown | Mỗi lớp một file theo chương, nén thành `.zip` |
| `.qtpkg` | Toàn bộ truyện (chương, nhân vật, xưng hô, sổ tay của truyện, từ điển truyện) |

**Sao lưu**: ở trang *Tủ truyện* (nút đầu tiên trên thanh dọc) có nút sao lưu dưới mỗi bìa truyện → tải file `.qtpkg`. Sổ tay chung phải xuất riêng từ khung Sổ tay (JSON là đầy đủ nhất). Lịch sử hoàn tác không nằm trong `.qtpkg`.

---

## 9. Đưa bản web lên trang web

- Chép nguyên `dist/web/` lên host tĩnh bất kỳ; đặt trong **thư mục con** cũng chạy vì mọi đường dẫn đều tương đối.
- Nên dùng **HTTPS**: trình duyệt chỉ cho giữ dữ liệu lâu dài và cache từ điển trên trang bảo mật.
- Thư mục `dicts/` (khoảng 15 MB nén) là bộ từ điển gốc; trình duyệt tải một lần rồi cache lại. Host tự giải nén `.gz` hay không đều được.
- Không cần cấu hình máy chủ, không có biến môi trường, không có cơ sở dữ liệu.
- Mỗi người truy cập có kho dữ liệu riêng trong trình duyệt của họ; trang web không nhìn thấy truyện của ai.

Chưa thử trên hosting thật; mới chạy bằng máy chủ tĩnh cục bộ.

---

## 10. Kết nối AI

AI chỉ dùng để tra từ khó và phân tích người nói; mọi tính năng khác chạy không cần AI. Vào **Cài đặt → Kết nối AI**.

### Trên bản exe (đăng nhập bằng nút bấm)

1. Bấm **Tải và cài tự động**: app tải bản phát hành mới nhất của CLIProxyAPI từ GitHub (`router-for-me/CLIProxyAPI`), kiểm tra mã SHA-256, tự sinh cổng, khoá API và file cấu hình, rồi chạy ngầm chỉ trên `127.0.0.1`. Nếu đã có sẵn file thì bấm *Tôi đã có sẵn file cli-proxy-api…*
2. Bấm đăng nhập **Codex / Claude / Gemini**: trình duyệt mở trang đăng nhập của nhà cung cấp; xong thì tài khoản hiện trong danh sách.
3. Chọn model. Không phải nhập địa chỉ hay khoá nào.

Những lần sau app tự chạy lại bộ kết nối khi mở.

### Trên bản web

Trang web không tự làm OAuth được. Có ba cách:

- **Ghép nối với bản exe đang mở**: bấm *Kết nối*; bản exe hiện hộp hỏi "Cho trang web này dùng tài khoản AI?" một lần cho mỗi địa chỉ trang. Trang web chỉ nhận một khoá riêng, không bao giờ thấy khoá thật.
- **Proxy đang chạy sẵn trên máy**: app tự dò cổng 8317 (CLIProxyAPI) và 2455 (codex-lb); nhập khoá của proxy đó.
- **Nhập tay** địa chỉ và khoá của bất kỳ dịch vụ tương thích OpenAI nào (kể cả API chính thức).

### Lưu ý

- Dùng tài khoản thuê bao (ChatGPT, Claude, Gemini) qua proxy bên thứ ba **có thể trái điều khoản** của nhà cung cấp và tài khoản có thể bị hạn chế. Dùng khoá API chính thức thì không vướng điều này.
- Bản CLIProxyAPI hiện tại không có đường đăng nhập Gemini CLI; nút đó tự ẩn sau lần thử đầu.
- Cầu nối cục bộ dùng cổng cố định `47831`, chỉ nghe trên `127.0.0.1`.
- **Chưa kiểm chứng**: tải và đăng nhập với CLIProxyAPI thật (mới chạy với proxy giả lập trong test); ghép nối web ↔ exe từ một trang HTTPS thật (trình duyệt có thể hỏi quyền truy cập mạng cục bộ, Safari nhiều khả năng chặn).

---

## 11. Từ điển

Bộ gốc đi kèm, tải bằng `npm run fetch-dicts` vào `data/dicts/`:

| File | Vai trò | Nguồn |
|---|---|---|
| `VietPhrase.txt`, `Names.txt`, `ChinesePhienAmWords.txt`, `Pronouns.txt`, `rule.txt` | Dịch máy | `duongden/script-vietphrase-translator`, GPL-3.0 |
| `cedict.txt` | Tra nghĩa | CC-CEDICT, CC BY-SA 4.0 |
| `EnViet.txt` (117.218 mục) | Dịch máy và tra nghĩa tiếng Anh | Wiktionary tiếng Việt, qua bản trích của [kaikki.org](https://kaikki.org/viwiktionary/), CC BY-SA 4.0 |
| `KoViet.txt` (45.808 mục) | Dịch máy và tra nghĩa tiếng Hàn | [Từ điển tiếng Hàn cơ sở](https://krdict.korean.go.kr) của Viện Quốc ngữ Quốc gia Hàn Quốc, qua bộ dữ liệu [basic_korean_dict](https://huggingface.co/datasets/hac541309/basic_korean_dict), CC BY-SA 2.0 KR |

`EnViet.txt` và `KoViet.txt` được `scripts/lang-dicts.mjs` dựng từ dữ liệu gốc: lọc phần tiếng Việt, bỏ ví dụ, đổi sang dạng `từ={loại từ} nghĩa/nghĩa`. Hai file này chỉ nạp khi mở truyện tiếng đó hoặc dán vào Dịch nhanh. Số mục đếm lúc tải tháng 12/2026; tải lại về sau có thể khác vì Wiktionary được cập nhật thường xuyên.

- Từ điển là **dữ liệu tách rời**, không nhúng vào mã nguồn; ghi nguồn trong `NGUON.md`.
- **Nạp thêm từ điển của bạn**: Cài đặt → Từ điển → thả file `.txt` định dạng QT (hoặc `.zip`). App nhận theo tên: `VietPhrase*.txt`, `Names*.txt`, `ChinesePhienAmWords.txt`, `Pronouns.txt`, `LuatNhan.txt` / `rule.txt`; để tra nghĩa: `LacViet*.txt`, `ThieuChuu*.txt`, `Babylon*.txt`, `cedict*.txt`. Truyện Anh nhận `EnViet*.txt`, `AnhViet*.txt`; truyện Hàn nhận `KoViet*.txt`, `HanQuocViet*.txt`. File tự nạp được ưu tiên hơn bộ gốc; từng file gốc có thể tắt.
- Thứ tự ưu tiên khi dịch truyện Trung: Names của truyện → Names chung → luật nhân → Pronouns → VietPhrase → phiên âm từng chữ; khớp cụm dài nhất.

---

## 12. Dành cho người phát triển

Cần Node.js 22.12 trở lên.

```bash
npm install
```

```bash
npm run fetch-dicts
```

| Lệnh | Tác dụng |
|---|---|
| `npm run dev` | Chạy bản web ở chế độ phát triển (Vite) |
| `npm test` | Chạy toàn bộ test (54 test) |
| `npm run typecheck` | Kiểm tra kiểu TypeScript |
| `npm run build:web` | Nén từ điển + build bản web vào `dist/web/` |
| `npm run build` | Build bản web và phần Electron |
| `npm run serve` | Phục vụ `dist/web/` ở cổng 5174 |
| `npm run zip:web` | Tạo `release/truyen-studio-web.zip` |
| `npm run app` | Build rồi chạy bằng Electron |
| `npm run dist` | Build tất cả, tạo zip web và exe portable trong `release/` |
| `npm run huong-dan` | Cập nhật mục Tính năng của README gốc từ `src/ui/guide/features.ts` |
| `npm run pack-qtp -- <thư mục .qtp>` | Đóng thư mục `.qtp` (dữ liệu của bản 0.1.0) thành `.qtpkg` để thả vào app |

### Cấu trúc mã nguồn

```
src/core/      Lõi thuần TypeScript: engine dịch, từ điển, căn đoạn, thoại, đại từ, bảng
src/backend/   Dịch vụ không phụ thuộc nền tảng: lưu trữ, nhập, xuất, AI, định tuyến
src/web/       Lưu IndexedDB, Web Worker, lớp gọi hàm từ giao diện
src/ui/        Giao diện React (dockview, zustand); shell/ là khung app, panels/ là các khung làm việc, guide/ là phần Hướng dẫn và truyện mẫu
src/electron/  Vỏ exe: giao thức app://, quản lý CLIProxyAPI, cầu nối cục bộ
src/node/      Lưu trữ trên thư mục, dùng cho các script
scripts/       Tải/nén từ điển, máy chủ tĩnh, đóng gói
tests/         Test lõi, backend và kết nối AI (proxy giả lập)
```

Toàn bộ xử lý nặng (dịch, nhập, xuất, tìm kiếm) chạy trong Web Worker nên giao diện không bị đứng. Bản exe nạp đúng bộ file tĩnh của bản web qua `app://studio/`.

Phông chữ đóng gói kèm app (không tải từ mạng): Be Vietnam Pro và Bricolage Grotesque, giấy phép OFL-1.1. Biểu tượng: Lucide, giấy phép ISC.

### Định dạng `.qtpkg`

Là file zip gồm: `project.json`, `chapters/NNNN.json`, `characters.json`, `address.json`, `glossary.json` (sổ tay của truyện), `issues.json`, `dict/Names.txt`, `dict/VietPhrase.txt`.

---

## 13. Giới hạn đã biết

- Không có tài khoản người dùng hay đồng bộ giữa các máy; muốn có thì phải thêm máy chủ.
- Gán người nói bằng luật không thể đúng hết, nên mọi đề xuất đều qua bảng duyệt kèm độ tin cậy.
- Bản máy tiếng Anh và tiếng Hàn chỉ ở mức đọc hiểu (mục 3); mới thử với các đoạn văn tự viết, chưa thử với truyện dài thật.
- File `.doc` đời cũ chỉ lấy văn bản thuần và chưa thử trên file thật.
- Cửa sổ tách rời và chọn thư mục bằng hộp thoại hệ thống chưa được kiểm thử kỹ.
- File exe chưa ký số, Windows có thể hiện cảnh báo SmartScreen ở lần chạy đầu.
