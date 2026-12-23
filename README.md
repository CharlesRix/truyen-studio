# Truyện Studio

App hỗ trợ dịch truyện Trung, Anh, Hàn → Việt kiểu Quick Translator: tra từ, dịch máy theo từ điển (VietPhrase cho tiếng Trung), dịch và hiệu đính theo từng đoạn, bảng nhân vật và xưng hô, sổ tay, soát lỗi, xuất DOCX/HTML/XLSX/TXT.

Chạy trên trình duyệt hoặc bằng file exe trên Windows. Truyện nằm trên máy bạn, không có máy chủ, không cần tài khoản.

![Khung Dịch: bản Trung, VietPhrase và bản dịch xếp dưới nhau theo từng đoạn](.github/images/dich.png)

| Truyện gốc | Bản máy có sẵn | Từ điển đi kèm |
|---|---|---|
| Tiếng Trung | VietPhrase, Names, luật nhân, Hán Việt | VietPhrase, CC-CEDICT |
| Tiếng Anh | Ghép nghĩa theo từ điển, sắp lại trật tự từ | Anh–Việt, 117.000 mục từ Wiktionary tiếng Việt |
| Tiếng Hàn | Ghép nghĩa theo từ điển, sắp lại trật tự từ, kèm Hán Việt | Hàn–Việt, 45.000 mục từ Từ điển tiếng Hàn cơ sở |

App tự nhận ngôn ngữ khi nhập file. Bản máy tiếng Anh và tiếng Hàn **thô hơn VietPhrase**: dùng để đọc hiểu và làm nền hiệu đính, chưa phải bản dịch đăng được.

> Dự án công khai và miễn phí, ai cũng tải về dùng được. Nếu thấy có ích, bạn bấm **★ Star** ở đầu trang giúp nhé: đó là cách dễ nhất để tác giả biết có người dùng. Không bấm vẫn dùng bình thường.

**Mục lục:** [Tải và cài đặt](#tải-và-cài-đặt) · [Bắt đầu trong 5 bước](#bắt-đầu-trong-5-bước) · [Tính năng](#tính-năng) · [Báo lỗi và góp ý](#báo-lỗi-và-góp-ý) · [Tài liệu khác](#tài-liệu-khác)

## Tải và cài đặt

| Bạn dùng | Chọn |
|---|---|
| Windows, không muốn cài thêm gì | [Cách 1: tải file exe](#cách-1-tải-file-exe-windows) |
| macOS, Linux, hoặc muốn tự sửa app | [Cách 2: chạy từ mã nguồn](#cách-2-chạy-từ-mã-nguồn-windows-macos-linux) |
| Muốn đưa app lên trang web của mình | [Cách 3: bản web tĩnh](#cách-3-đưa-lên-trang-web) |

### Cách 1: tải file exe (Windows)

1. Mở trang [Releases](https://github.com/CharlesRix/truyen-studio/releases).
2. Ở bản mới nhất, tải file `TruyenStudio-….exe`. Trang chưa có file nào thì dùng Cách 2.
3. Chạy file vừa tải. Đây là bản portable, không cần cài.

File chưa ký số nên Windows có thể hiện cảnh báo SmartScreen. Chỉ chọn **More info → Run anyway** khi bạn chắc file được tải từ đúng trang Releases ở trên.

### Cách 2: chạy từ mã nguồn (Windows, macOS, Linux)

1. Cài [Node.js](https://nodejs.org) bản 22.12 trở lên (chọn bản LTS).
2. Tải mã nguồn. Không có Git thì bấm **Code → Download ZIP** ở đầu trang này rồi giải nén. Có Git thì chạy:

   ```bash
   git clone https://github.com/CharlesRix/truyen-studio.git
   ```

3. Mở cửa sổ lệnh trong thư mục `app` của phần vừa tải. Trên Windows: mở thư mục `app`, gõ `cmd` vào thanh địa chỉ rồi Enter.
4. Cài thư viện (chỉ làm lần đầu):

   ```bash
   npm install
   ```

5. Tải bộ từ điển (chỉ làm lần đầu):

   ```bash
   npm run fetch-dicts
   ```

6. Chạy app:

   ```bash
   npm run dev
   ```

7. Mở <http://localhost:5173>. Thấy trang **Tủ truyện** là xong. Giữ cửa sổ lệnh mở trong lúc dùng.

Những lần sau chỉ cần bước 6 và 7. Muốn tự tạo file exe, chạy `npm run dist` trên Windows; kết quả nằm trong `app/release/`.

**Cập nhật bản mới:** tải lại mã nguồn (hoặc `git pull`), rồi chạy lại từ bước 4. Truyện nằm trong trình duyệt nên vẫn còn, miễn là bạn mở bằng cùng trình duyệt và cùng địa chỉ. Nên [sao lưu](#tính-năng) trước khi cập nhật.

### Cách 3: đưa lên trang web

Chạy bước 1 đến 5 của Cách 2, rồi:

```bash
npm run build:web
```

Chép toàn bộ `app/dist/web/` lên host tĩnh bất kỳ. Chi tiết ở [mục 9 của app/README.md](app/README.md#9-đưa-bản-web-lên-trang-web).

### Khi cài bị lỗi

| Hiện tượng | Cách xử lý |
|---|---|
| `npm` không được nhận ra | Cài Node.js rồi đóng và mở lại cửa sổ lệnh |
| PowerShell báo không cho chạy script `npm.ps1` | Dùng Command Prompt (`cmd`) thay cho PowerShell |
| Báo `Unsupported engine` hoặc lỗi lạ khi chạy `npm run dev` | Gõ `node -v`; dưới 22.12 thì cài bản mới hơn |
| `Port 5173 is already in use` | App đang chạy ở cửa sổ lệnh khác; dùng cửa sổ đó hoặc đóng nó đi |
| Báo `Chưa có data/dicts` | Chạy `npm run fetch-dicts`, rồi `npm run dev` |

Vẫn không được thì [gửi phiếu báo lỗi](https://github.com/CharlesRix/truyen-studio/issues/new?template=bao-loi.yml) kèm nội dung cửa sổ lệnh.

## Bắt đầu trong 5 bước

1. Ở **Tủ truyện**, bấm **Mở truyện mẫu** để thử ngay, hoặc thả file raw của bạn vào ô thả file.
2. Bấm vào một từ ở dòng bản gốc để tra nghĩa; tên riêng thì bấm **+ Name** để lần sau dịch đúng.
3. Bấm vào dòng bản dịch để viết. **Ctrl+Enter** lưu và sang đoạn kế.
4. Sang **Soát** (**Alt+3**) để dò lỗi và sửa xưng hô hàng loạt.
5. Bấm **Xuất** để lấy file Word, và tải gói `.qtpkg` ở **Tủ truyện** để sao lưu.

Trong app, bấm **Hướng dẫn** trên thanh dọc (hoặc **F1**), chọn tính năng rồi bấm **Làm thử từng bước**: app tự mở đúng chỗ và khoanh lại nơi cần bấm.

![Ngăn dẫn từng bước đang khoanh chỗ cần bấm](.github/images/huong-dan.png)

## Tính năng

Bấm vào từng mục để xem các bước.

<!-- tinh-nang: sinh bằng `npm run huong-dan`, đừng sửa tay -->

### Bắt đầu

<details>
<summary><b>Tạo truyện từ file raw</b>: Thả file truyện tiếng Trung, Anh hoặc Hàn vào là có ngay một truyện đã tách chương, sẵn sàng để dịch.</summary>

1. Mở **Tủ truyện** ở đầu thanh dọc bên trái.
2. Thả file .txt, .docx, .doc, .md, cả thư mục hoặc file .zip vào ô thả file. Một file chứa cả truyện được tự tách theo dòng tiêu đề: “第…章”, “Chapter…” hay “…화”.
3. App tự nhận ngôn ngữ gốc và báo lại nếu là tiếng Anh hoặc tiếng Hàn. Nhận sai thì đổi ở **Cài đặt → Truyện này → Ngôn ngữ gốc**.
4. Muốn đặt tên trước thì gõ tên truyện rồi bấm **Tạo**, sau đó nhập file.
5. Mỗi truyện là một cuốn sách trên kệ. Bấm vào bìa để mở.

Làm thử trong app: **Hướng dẫn** (F1) → **Tạo truyện từ file raw** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=T%E1%BA%A1o+truy%E1%BB%87n+t%E1%BB%AB+file+raw)

</details>

<details>
<summary><b>Nhập thêm chương và bản dịch có sẵn</b>: Thêm raw vào truyện đang mở, đưa bản dịch cũ vào một lớp, hoặc tạo nền dịch máy để sửa.</summary>

1. Bấm **Nhập** trên thanh dọc. Mục 1 nhận thêm file raw.
2. Mục 2 nhận bản dịch có sẵn: chọn lớp, rồi thả thư mục hoặc .zip, mỗi file một chương như chuong_012.txt. Đoạn được tự căn với raw.
3. Mục 3 điền sẵn bản dịch máy vào những chương còn trống, để bạn có nền mà sửa. Truyện Trung dùng VietPhrase; truyện Anh, Hàn dùng từ điển nên bản nháp thô hơn, chủ yếu để đọc hiểu.

Làm thử trong app: **Hướng dẫn** (F1) → **Nhập thêm chương và bản dịch có sẵn** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=Nh%E1%BA%ADp+th%C3%AAm+ch%C6%B0%C6%A1ng+v%C3%A0+b%E1%BA%A3n+d%E1%BB%8Bch+c%C3%B3+s%E1%BA%B5n)

</details>

<details>
<summary><b>Danh sách chương</b>: Tìm chương, xem tiến độ, đổi tên hoặc xoá chương.</summary>

1. Ở danh sách chương, gõ tên, số chương, hoặc một khoảng như 12-40 để lọc. Ô bên cạnh lọc chương chưa dịch hoặc chưa duyệt xong.
2. Bấm vào chương để mở. Bấm chuột phải để đổi tên hoặc xoá.
3. Thanh đáy có nút chương trước, chương sau và thanh kéo tới đoạn. Phím tắt: **Ctrl+Alt+←** và **Ctrl+Alt+→**.

Làm thử trong app: **Hướng dẫn** (F1) → **Danh sách chương** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=Danh+s%C3%A1ch+ch%C6%B0%C6%A1ng)

</details>

<details>
<summary><b>Không gian làm việc và khung</b>: Bốn cách bày bàn làm việc cho bốn việc khác nhau; mỗi cách tự nhớ bố cục riêng theo từng truyện.</summary>

1. Chuyển giữa **Dịch**, **Đối chiếu**, **Soát** và **Từ vựng** trên thanh dọc, hoặc bấm **Alt+1** đến **Alt+4**.
2. Nút **Khung** mở thêm công cụ hoặc lớp văn bản. Kéo tên khung để xếp cạnh nhau. Lỡ tay thì chọn **Đặt lại bố cục không gian này**.
3. Ba nút ở góc khung: xem hướng dẫn, phóng to, tách ra cửa sổ riêng.
4. **Ctrl+K** mở bảng lệnh: gõ không dấu để tìm chương, khung hay thao tác bất kỳ.

Làm thử trong app: **Hướng dẫn** (F1) → **Không gian làm việc và khung** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=Kh%C3%B4ng+gian+l%C3%A0m+vi%E1%BB%87c+v%C3%A0+khung)

</details>

### Dịch

<details>
<summary><b>Dịch theo từng đoạn</b>: Khung Dòng dịch xếp bản gốc, bản máy và bản của bạn ngay dưới nhau trong một thẻ, mỗi đoạn một thẻ.</summary>

1. Bấm tên lớp để ẩn hoặc hiện lớp đó trong thẻ: bản gốc, Hán Việt, bản máy, bản dịch. Truyện tiếng Anh không có lớp Hán Việt.
2. Ô **Ghi vào** chọn lớp nhận bản dịch. Mọi công cụ hiệu đính cũng sửa trên lớp này.
3. Bấm vào dòng bản dịch để sửa. **Ctrl+Enter** lưu và sang đoạn kế, **Ctrl+S** lưu, **Esc** bỏ phần vừa gõ.
4. Rê chuột vào thẻ để hiện các nút: đổi trạng thái duyệt, ghi chú, đánh dấu, gộp với đoạn trên.

Làm thử trong app: **Hướng dẫn** (F1) → **Dịch theo từng đoạn** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=D%E1%BB%8Bch+theo+t%E1%BB%ABng+%C4%91o%E1%BA%A1n)

</details>

<details>
<summary><b>Đối chiếu các lớp</b>: Đặt raw, Hán Việt, bản máy và các bản dịch cạnh nhau, cuộn cùng nhau, tô chỗ khác biệt.</summary>

1. Bấm **Đối chiếu** trên thanh dọc. Cuộn một khung thì các khung kia chạy theo.
2. Ở khung bản dịch, chọn **So với…** để tô khác biệt: xanh là phần có ở lớp này, đỏ gạch là phần chỉ có ở lớp kia.
3. **Lấy nội dung từ…** chép nội dung chương này từ một lớp khác sang.

Làm thử trong app: **Hướng dẫn** (F1) → **Đối chiếu các lớp** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=%C4%90%E1%BB%91i+chi%E1%BA%BFu+c%C3%A1c+l%E1%BB%9Bp)

</details>

<details>
<summary><b>Dịch nhanh</b>: Dán một đoạn tiếng Trung, Anh hoặc Hàn bất kỳ, xem bản máy và phiên âm ngay, không cần tạo chương.</summary>

1. Dán văn bản vào khung **Dịch nhanh**. App tự nhận ngôn ngữ, bản dịch hiện bên cạnh sau một nhịp.
2. Đổi giữa một nghĩa, mọi nghĩa và phiên âm, rồi bấm **Chép kết quả**.

Làm thử trong app: **Hướng dẫn** (F1) → **Dịch nhanh** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=D%E1%BB%8Bch+nhanh)

</details>

<details>
<summary><b>Nhãn người nói</b>: App đoán ai nói với ai ở mỗi câu thoại, làm căn cứ để sửa xưng hô.</summary>

1. Bật hoặc tắt nhãn bằng nút **Người nói** ở thanh đáy.
2. Nhãn nằm trước câu thoại ở dòng bản gốc. Bấm vào để chọn lại người nói và người nghe nếu app đoán sai.
3. Phải khai báo nhân vật ở khung **Nhân vật & xưng hô** trước thì nhãn mới có tên.

Làm thử trong app: **Hướng dẫn** (F1) → **Nhãn người nói** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=Nh%C3%A3n+ng%C6%B0%E1%BB%9Di+n%C3%B3i)

</details>

### Tra cứu và từ vựng

<details>
<summary><b>Tra cứu</b>: Xem nghĩa của từ trong mọi từ điển đang bật, rồi thêm ngay vào từ điển của truyện.</summary>

1. Bấm vào một từ ở dòng bản gốc, hoặc bôi đen cả cụm. Cũng có thể gõ thẳng vào ô tra. Từ tiếng Anh, tiếng Hàn đã chia được đưa về nguyên dạng: drew → draw, 열었다 → 열다.
2. Nghĩa hiện ở khung **Tra cứu**. Bấm vào một nghĩa để chọn, rồi bấm **+ Name** cho tên riêng hoặc **+ VietPhrase** (truyện Anh, Hàn: **+ Cụm từ**) cho từ thường.
3. **＋ Sổ tay** lưu kèm ghi chú và chỗ đang đọc. **Hỏi AI** giải thích theo ngữ cảnh, cần kết nối AI trước.

Làm thử trong app: **Hướng dẫn** (F1) → **Tra cứu** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=Tra+c%E1%BB%A9u)

</details>

<details>
<summary><b>Từ điển truyện</b>: Tên riêng và cụm từ (VietPhrase) của riêng truyện này; tên riêng luôn thắng mọi từ điển khác khi dịch.</summary>

1. Ở khung **Từ điển truyện**, gõ cụm gốc và cách dịch rồi bấm **Thêm**. Bản dịch máy đổi theo ngay.
2. **Gợi ý tên** quét cả truyện, tìm các cụm có vẻ là tên người mà chưa có trong từ điển.

Làm thử trong app: **Hướng dẫn** (F1) → **Từ điển truyện** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=T%E1%BB%AB+%C4%91i%E1%BB%83n+truy%E1%BB%87n)

</details>

<details>
<summary><b>Nhân vật và xưng hô</b>: Khai báo nhân vật, đại từ ngôi ba và ai gọi ai là gì. Đây là căn cứ để sửa xưng hô hàng loạt.</summary>

1. Ở khung **Nhân vật & xưng hô**, mỗi nhân vật một dòng: tên Việt, tên trong raw, cách gọi khác, và **Ngôi ba** (y, hắn, anh…).
2. Thêm quy tắc có hướng: người nói, người nghe, gọi đối phương là gì, từ nào cần đổi, áp dụng từ chương nào.
3. Bấm **Lưu**. Bảng này chưa sửa gì trong bản dịch; việc sửa làm ở **Sửa xưng hô và ngôi ba hàng loạt**.

Làm thử trong app: **Hướng dẫn** (F1) → **Nhân vật và xưng hô** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=Nh%C3%A2n+v%E1%BA%ADt+v%C3%A0+x%C6%B0ng+h%C3%B4)

</details>

<details>
<summary><b>Sổ tay</b>: Từ điển cá nhân: một từ nghĩa là gì, dịch thế nào, nhắc tới ở chương nào. Lưu riêng cho truyện hoặc dùng chung.</summary>

1. Ở khung **Sổ tay**, bấm **＋ Thêm**, hoặc bấm **＋ Sổ tay** ở khung Tra cứu để điền sẵn từ đang tra.
2. Tìm bằng từ khoá. Gõ “ch 59” để xem mục nhắc tới ở chương 59, “#thẻ” để lọc theo thẻ.
3. Xuất hoặc nhập Excel, CSV, JSON ở hàng dưới ô tìm. JSON giữ đủ mọi thông tin để nhập lại.

Làm thử trong app: **Hướng dẫn** (F1) → **Sổ tay** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=S%E1%BB%95+tay)

</details>

<details>
<summary><b>Nhập bảng từ Excel</b>: Đưa cả bảng tên riêng, nhân vật, xưng hô hay sổ tay từ Excel, CSV hoặc Google Sheets vào truyện.</summary>

1. Bấm **Nhập bảng…** ở khung **Từ điển truyện** hoặc **Nhân vật & xưng hô**, rồi thả file .xlsx, .csv hoặc .tsv. App tự đoán loại bảng và cột.
2. Hoặc chép các ô trong bảng tính rồi dán thẳng vào ô bên dưới.
3. Chưa có bảng? Tải file mẫu đúng cột về điền. Trước khi áp dụng luôn có bước xem trước.

Làm thử trong app: **Hướng dẫn** (F1) → **Nhập bảng từ Excel** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=Nh%E1%BA%ADp+b%E1%BA%A3ng+t%E1%BB%AB+Excel)

</details>

### Hiệu đính

<details>
<summary><b>Sửa xưng hô và ngôi ba hàng loạt</b>: App đề xuất, bạn tick chọn rồi mới áp dụng. Không thao tác nào tự sửa bản dịch.</summary>

1. Ở khung **Duyệt thay đổi**, chọn **Xưng hô** để sửa lời thoại, hoặc **Ngôi ba** để sửa lời kể. Cần khai báo nhân vật trước.
2. Chọn phạm vi chương rồi bấm **Tạo đề xuất**.
3. Xem từng mục: chữ gạch là bản cũ, chữ xanh là bản mới. Tick mục đồng ý rồi bấm **Áp dụng**.
4. Đổi ý thì bấm **Hoàn tác** ở đầu trang để quay về trước bất kỳ lần áp dụng nào còn trong danh sách.

Làm thử trong app: **Hướng dẫn** (F1) → **Sửa xưng hô và ngôi ba hàng loạt** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=S%E1%BB%ADa+x%C6%B0ng+h%C3%B4+v%C3%A0+ng%C3%B4i+ba+h%C3%A0ng+lo%E1%BA%A1t)

</details>

<details>
<summary><b>Tìm và thay</b>: Tìm trên mọi lớp; thay có điều kiện: chỉ lời thoại, chỉ lời kể, chỉ khi một người nói với một người khác.</summary>

1. Ở khung **Duyệt thay đổi**, chọn **Tìm / thay**.
2. Gõ chữ cần tìm và chữ thay. **Chỉ tìm** liệt kê kết quả mà không sửa gì.
3. Bấm **Tạo đề xuất**, tick những chỗ muốn thay rồi bấm **Áp dụng**.

Làm thử trong app: **Hướng dẫn** (F1) → **Tìm và thay** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=T%C3%ACm+v%C3%A0+thay)

</details>

<details>
<summary><b>Soát lỗi</b>: Dò sót chữ gốc, đoạn trống, độ dài bất thường, tên viết sai, lệch số liệu, ký tự lạ.</summary>

1. Ở khung **Vấn đề**, chọn phạm vi chương rồi bấm **Soát lỗi**. Tick thêm hoặc bớt loại lỗi ở hàng dưới.
2. Bấm vào một lỗi để nhảy tới đúng đoạn.
3. Lỗi dấu câu và tên mất dấu sửa được cả loạt ở **Sửa lỗi tự động** trong khung **Duyệt thay đổi**.

Làm thử trong app: **Hướng dẫn** (F1) → **Soát lỗi** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=So%C3%A1t+l%E1%BB%97i)

</details>

### Xuất, sao lưu và cài đặt

<details>
<summary><b>Xuất file</b>: Xuất Word, HTML, Excel, TXT, Markdown: bản song song nhiều cột hoặc bản đọc liền mạch.</summary>

1. Bấm **Xuất** trên thanh dọc, chọn định dạng và khoảng chương.
2. Tick các lớp muốn xuất; mũi tên đổi thứ tự cột.
3. Bấm **Xuất và tải xuống**.

Làm thử trong app: **Hướng dẫn** (F1) → **Xuất file** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=Xu%E1%BA%A5t+file)

</details>

<details>
<summary><b>Sao lưu và chuyển máy</b>: Truyện chỉ nằm trong máy bạn, không có bản nào trên mạng. Hãy tải gói .qtpkg định kỳ.</summary>

1. Dưới mỗi bìa truyện có nút tải gói sao lưu **.qtpkg**. Gói chứa mọi chương, lớp dịch, nhân vật và từ điển của truyện.
2. Sang máy khác, thả file .qtpkg vào ô thả file ở **Tủ truyện** để mở lại nguyên truyện.
3. Sổ tay dùng chung không nằm trong gói; tải riêng ở **Cài đặt → Lưu trữ**. Nên bấm thêm **Yêu cầu giữ dữ liệu lâu dài** nếu có.

Làm thử trong app: **Hướng dẫn** (F1) → **Sao lưu và chuyển máy** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=Sao+l%C6%B0u+v%C3%A0+chuy%E1%BB%83n+m%C3%A1y)

</details>

<details>
<summary><b>Nạp thêm từ điển</b>: Dùng thêm file từ điển Quick Translator của bạn, hoặc tắt bớt file trong bộ gốc.</summary>

1. Mở **Cài đặt → Từ điển** rồi thả file .txt hoặc .zip vào ô thả file. Tên file quyết định cách dùng, ví dụ VietPhrase*.txt, Names*.txt, LacViet*.txt; với truyện Anh là EnViet*.txt, truyện Hàn là KoViet*.txt.
2. File của bạn được ưu tiên hơn bộ gốc. Bấm **tắt** để bỏ qua một file gốc.

Làm thử trong app: **Hướng dẫn** (F1) → **Nạp thêm từ điển** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=N%E1%BA%A1p+th%C3%AAm+t%E1%BB%AB+%C4%91i%E1%BB%83n)

</details>

<details>
<summary><b>Kết nối AI (không bắt buộc)</b>: AI chỉ dùng để giải nghĩa từ khó và phân tích người nói. Mọi tính năng khác chạy không cần AI.</summary>

1. Mở **Cài đặt → Kết nối AI**. Bản exe đăng nhập ngay tại đó bằng nút bấm. Bản web dùng nhờ bản exe đang mở trên cùng máy.
2. Hoặc mở phần **Nhập tay địa chỉ và khoá** để dùng khoá API chính thức của bạn.
3. Đăng nhập tài khoản thuê bao qua proxy có thể trái điều khoản của nhà cung cấp. Khoá API chính thức thì không vướng.

Làm thử trong app: **Hướng dẫn** (F1) → **Kết nối AI (không bắt buộc)** → **Làm thử từng bước**. [Hỏi về phần này](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml&tinh-nang=K%E1%BA%BFt+n%E1%BB%91i+AI+%28kh%C3%B4ng+b%E1%BA%AFt+bu%E1%BB%99c%29)

</details>

<!-- /tinh-nang -->

## Báo lỗi và góp ý

Mọi góp ý đi qua [Issues](https://github.com/CharlesRix/truyen-studio/issues). Bạn cần một tài khoản GitHub (miễn phí).

| Bạn muốn | Mở phiếu |
|---|---|
| Báo app chạy sai, bị treo, mất chữ | [Báo lỗi](https://github.com/CharlesRix/truyen-studio/issues/new?template=bao-loi.yml) |
| Xin thêm hoặc đổi tính năng | [Đề xuất](https://github.com/CharlesRix/truyen-studio/issues/new?template=de-xuat.yml) |
| Hỏi cách dùng | [Hỏi cách dùng](https://github.com/CharlesRix/truyen-studio/issues/new?template=hoi-cach-dung.yml) |
| Cho tác giả biết bạn đang dùng (không bắt buộc) | [Đăng ký sử dụng](https://github.com/CharlesRix/truyen-studio/issues/new?template=dang-ky-su-dung.yml) |

Trước khi gửi, hãy tìm xem đã có ai nêu chưa. Phiếu hiện công khai: đừng dán nội dung truyện dài, khoá API, email hay thông tin riêng.

## Tài liệu khác

- [app/README.md](app/README.md): tài liệu đầy đủ, phím tắt, sao lưu, kết nối AI, phần dành cho người phát triển.
- [LICENSE.md](LICENSE.md): điều khoản sử dụng và giấy phép của các thành phần đi kèm.
- [truyen-ruleset](https://github.com/CharlesRix/truyen-ruleset): quy trình dịch truyện bằng AI agent, nằm ở repo riêng.
