# Truyện Studio

App hỗ trợ dịch truyện Trung, Anh, Hàn → Việt (React + Vite + Electron), mã nguồn ở `app/`. Hướng dẫn và cấu trúc mã: `app/README.md`.

Repo này **công khai** và chỉ chứa app. Quy trình dịch truyện bằng AI, ruleset và công cụ đóng gói `.qtpkg` nằm ở repo [truyen-ruleset](https://github.com/CharlesRix/truyen-ruleset); không thêm chúng vào đây.

## Khi sửa app

- Giữ `name: "truyen-studio"` và `build.appId` trong `app/package.json`: chúng quyết định thư mục dữ liệu của người dùng.
- Giữ nguyên `app/src/electron/` (phần AI cục bộ), trừ khi được giao sửa đúng phần đó.
- Chạy `npm test` và `npm run typecheck` trong `app/` trước khi commit.
- Đổi tính năng hay phím tắt thì cập nhật `app/README.md` và `app/src/ui/guide/features.ts` (nội dung nút Hướng dẫn), rồi chạy `npm run huong-dan` để cập nhật mục Tính năng ở README gốc. Thêm thư viện, phông hay từ điển thì cập nhật bảng giấy phép trong `LICENSE.md`.

## Không đưa vào repo

- Raw, bản dịch, gói `.qtpkg` hay dữ liệu riêng của bất kỳ bộ truyện nào. Ngoại lệ duy nhất: truyện mẫu tự viết trong `app/src/ui/guide/sample.ts`.
- Khoá API, token, `settings.json`, file trong `%APPDATA%\truyen-studio`.
- `.gitignore` chỉ theo dõi các mục được liệt kê; thêm file ở gốc repo thì phải khai báo ở đó.
