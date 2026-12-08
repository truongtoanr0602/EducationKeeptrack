# Bộ tài liệu ôn bảo vệ – Education Keeptrack

Thầy sẽ: (1) xem chạy thử toàn bộ web từ lúc đăng ký, (2) hỏi kiến trúc, (3) hỏi "phần này nằm ở đâu trong code", (4) hỏi "luồng này đi từ file nào qua file nào".

| File | Dùng khi |
|---|---|
| [01-kich-ban-demo.md](01-kich-ban-demo.md) | Chạy demo theo thứ tự: đăng ký → xác minh email → đăng nhập → kích hoạt dịch vụ → lớp → học sinh → lịch → điểm danh → học phí → QR → học tập → báo cáo PDF → Admin. Mỗi bước có câu nói mẫu và file code tương ứng. |
| [02-cau-hoi-kien-truc.md](02-cau-hoi-kien-truc.md) | Câu hỏi về kiến trúc, công nghệ, CSDL, bảo mật, giao tiếp giữa các module. |
| [03-ban-do-code.md](03-ban-do-code.md) | Bảng tra nhanh "chức năng X ở file nào". |
| [04-luong-file-qua-file.md](04-luong-file-qua-file.md) | 10 luồng chính, mỗi luồng đi từ màn hình UI → endpoint → service → domain → CSDL / module khác. |
| [05-cau-hoi-kho.md](05-cau-hoi-kho.md) | Câu hỏi "bẫy": đồng thời, chống gửi lặp, bảo mật, kiểm thử, triển khai, hạn chế. |

## Mẹo khi trả lời câu "ở đâu trong code"

1. Bắt đầu từ **màn hình** (`ui/src/<Tên>.tsx`), nói nó gọi **API nào** (`/api/...`).
2. Mở **file endpoint** của module (`src/Modules/<Module>/<Module>Module.cs` hoặc `*Endpoints.cs`), tìm dòng `Map...("/đường-dẫn")`.
3. Endpoint gọi **Service** trong `Application/` → service dùng **Domain** (luật nghiệp vụ) và **Infrastructure** (CSDL, R2, Chromium…).
4. Nếu cần dữ liệu module khác: qua **interface trong `src/Contracts/`**, không gọi thẳng bảng của module khác.

Trong VS Code: `Ctrl+P` gõ tên file, `Ctrl+Shift+F` tìm chuỗi đường dẫn API (ví dụ `"/transfer-request"`), `F12` nhảy tới định nghĩa.
