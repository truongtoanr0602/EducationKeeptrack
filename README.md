# Education Keeptrack

Hệ thống quản lý lớp học cho gia sư và giáo viên dạy thêm: lớp, học sinh, lịch và điểm danh, học phí theo buổi, bài đánh giá theo kỹ năng, kế hoạch ôn tập, báo cáo gửi phụ huynh. Dự án có phần **cá nhân hoá lớp học bằng học máy và AI**: biết từng học sinh mạnh hay yếu ở kỹ năng nào để lập kế hoạch ôn tập phù hợp.

Dự án là sản phẩm của nhóm 4 thành viên, dùng cho môn *Đồ án phát triển ứng dụng phía máy chủ nâng cao* và môn *Học máy nâng cao*.

## Mục lục

1. [Tính năng chính](#tính-năng-chính)
2. [Học máy và AI trong dự án](#học-máy-và-ai-trong-dự-án)
3. [Kiến trúc](#kiến-trúc)
4. [Công nghệ](#công-nghệ)
5. [Cài đặt và chạy](#cài-đặt-và-chạy)
6. [Kiểm thử](#kiểm-thử)
7. [Chạy đánh giá mô hình](#chạy-đánh-giá-mô-hình)
8. [Triển khai](#triển-khai)
9. [Cấu trúc thư mục](#cấu-trúc-thư-mục)
10. [Tài liệu](#tài-liệu)
11. [Demo](#demo)
12. [Giấy phép](#giấy-phép)

## Tính năng chính

| Nhóm | Nội dung |
|---|---|
| Tài khoản | Đăng ký giáo viên, xác minh email, Admin duyệt thanh toán và cấp quyền, đăng nhập Admin bằng mật khẩu và TOTP |
| Lớp học | Lớp, học sinh, ghi danh, lịch học, buổi học, học bù, điểm danh |
| Học phí | Đơn giá có hiệu lực theo ngày, học phí theo buổi, ghi nhận thu tiền, công nợ, nhắc nợ |
| Học tập | Chương trình theo kỹ năng, học liệu, bài đánh giá, kết quả theo kỹ năng, ngân hàng câu hỏi, bài thi, năng lực học sinh |
| Cá nhân hoá | Xác suất "đã biết" từng kỹ năng, xếp hạng kỹ năng cần ôn, dự thảo kế hoạch ôn tập tuần |
| AI | Chấm bài từ ảnh, nhận xét tháng gửi phụ huynh (giáo viên luôn duyệt) |
| Báo cáo | Báo cáo tháng xuất PDF và PNG, tài liệu xuất cho phụ huynh |

Giao diện ưu tiên điện thoại cho giáo viên (thanh điều hướng 4 tab, màn "Hôm nay" điểm danh trước).

## Học máy và AI trong dự án

Nguyên tắc chung: **việc nào tính được bằng quy tắc thì hệ thống tự tính; AI chỉ xếp thứ tự, giải thích hoặc soạn dự thảo; giáo viên là người duyệt và quyết định.**

| Thành phần | Loại | Mã nguồn |
|---|---|---|
| Quy tắc mức đạt (≥ 80% ở hai lần đánh giá khác nhau, mỗi lần ≥ 5 nhiệm vụ) | Quy tắc | `src/Modules/Learning/Domain/Competency.cs` |
| **Bayesian Knowledge Tracing**: xác suất học sinh đã biết từng kỹ năng, có hàm ước lượng tham số bằng cực đại hợp lý | Mô hình xác suất (học máy) | `src/Modules/Learning/Domain/Mastery/KnowledgeTracing.cs` |
| Xếp hạng kỹ năng cần ôn: điểm = 0,60·khoảng cách + 0,25·độ bất định + 0,15·độ lâu | Công thức heuristic | `src/Modules/Learning/Domain/Mastery/SkillPriority.cs` |
| Soạn kế hoạch ôn tập: chọn mục tiêu, học liệu, số phút | Thuật toán theo quy tắc | `src/Modules/Learning/Domain/Mastery/PlanDrafter.cs` |
| Chấm bài từ ảnh | LLM đa phương thức (Claude) | `src/Modules/Learning/Infrastructure/ClaudeAiGradingEngine.cs` |
| Nhận xét tháng | LLM (Claude) | `src/Modules/Reporting/Infrastructure/ClaudeAiCommentEngine.cs` |

Điểm cần biết:

- Mọi lời gọi LLM nằm sau interface (`IAiGradingEngine`, `IAiCommentEngine`, `IPlanExplainer`) và có bộ **mô phỏng** dùng khi chưa cấu hình khoá API, nên chạy và kiểm thử được mà không cần dịch vụ bên ngoài. Bộ mô phỏng không phải bằng chứng về chất lượng AI.
- Dự án không gửi tên hay thông tin liên hệ của học sinh ra dịch vụ AI.
- AI chỉ tạo **dự thảo**. Hạn mức lượt AI do Admin cấp, giữ trước và hoàn lại khi lỗi (xem `docs/adr/0003-service-access-and-ai.md`).
- Kết quả đánh giá mô hình hiện có là **dữ liệu mô phỏng**, chưa có học sinh thật. Xem `docs/ml/danh-gia-mo-hinh.md`, kèm phần hạn chế.

Tài liệu chi tiết: `docs/ml/co-che-ca-nhan-hoa-ai.md`, `docs/ml/danh-gia-mo-hinh.md`, `docs/ml/de-tai-dang-ky.md`.

## Kiến trúc

Modular monolith viết bằng .NET 10. Mỗi module có schema, DbContext và lịch sử migration riêng, giao tiếp qua hợp đồng công khai (`src/Contracts`) và hộp thư outbox, không đọc bảng của nhau.

| Module | Trách nhiệm |
|---|---|
| Host | Điểm vào, cấu hình, lệnh `--migrate`, `--setup-admin`, `--provision-teacher` (chỉ môi trường Development) |
| Identity | Danh tính, phiên đăng nhập, TOTP cho Admin |
| Classroom | Lớp, học sinh, ghi danh, lịch, buổi học, điểm danh |
| Billing | Đơn giá, học phí, thu tiền, công nợ, thống kê |
| ServiceAccess | Đăng ký dịch vụ, kỳ sử dụng, quyền AI, hạn mức lượt |
| Learning | Kỹ năng, kết quả, năng lực, BKT, kế hoạch ôn tập, bài thi, chấm bài từ ảnh |
| Reporting | Báo cáo tháng, nhận xét AI, xuất PDF/PNG |

Các quyết định thiết kế nằm ở `docs/adr/` (đọc `GLOSSARY.md` để nắm thuật ngữ).

## Công nghệ

- **Backend:** .NET 10, ASP.NET Core, ASP.NET Core Identity, EF Core, Npgsql
- **Cơ sở dữ liệu:** PostgreSQL 18
- **Lưu trữ tệp:** Cloudflare R2 (S3 API) cho ảnh bài làm và báo cáo
- **Giao diện:** React 19, TypeScript, Vite 7
- **Kiểm thử:** xUnit (API, cần PostgreSQL thật), Playwright (giao diện)
- **Triển khai:** Docker Compose, nginx, Jenkins

## Cài đặt và chạy

Yêu cầu: .NET SDK theo `global.json`, Node.js 22+, PostgreSQL 18 (hoặc Docker với Compose 2.24.4+).

```powershell
# 1. Tạo cơ sở dữ liệu rỗng trong PostgreSQL, rồi đặt chuỗi kết nối trong shell (không ghi vào Git)
$env:ConnectionStrings__Database = 'Host=127.0.0.1;Port=5432;Database=keeptrack_dev;Username=<user>;Password=<mật khẩu>'

# 2. Áp dụng migration cho mọi module
dotnet tool restore
dotnet run --project src/Host -- --migrate

# 3. Tạo tài khoản giáo viên demo (chỉ Development)
$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:Provision__Email = 'giaovien-demo@example.test'
$env:Provision__Password = '<mật khẩu mạnh, từ 12 ký tự>'
$env:Provision__Until = '<mốc UTC tương lai, ví dụ 2027-12-31T00:00:00Z>'
dotnet run --project src/Host -- --provision-teacher

# 4. Chạy backend
dotnet run --no-launch-profile --project src/Host --urls http://127.0.0.1:5080

# 5. Ở terminal khác, chạy giao diện
cd ui
npm ci
npm run dev
```

Mở http://127.0.0.1:5173 và đăng nhập bằng tài khoản vừa tạo. Không có tài khoản hay mật khẩu nào được viết cứng trong mã.

**Cấu hình AI (không bắt buộc).** Không đặt khoá thì dùng bộ mô phỏng. Muốn gọi LLM thật, đặt biến môi trường `Reporting__AiComment__ApiKey` và `Learning__AiGrading__ApiKey` (khoá Anthropic). Lưu khoá ở nơi ngoài Git.

**Cloudflare R2.** Báo cáo PDF và ảnh bài làm cần một bucket riêng tư. Xem `.env.example` và `docs/ghi-chu-phat-trien.md`. Các chức năng không dùng tệp vẫn chạy khi chưa cấu hình R2.

## Kiểm thử

```powershell
# API (xUnit): cần máy chủ PostgreSQL riêng cho kiểm thử, tài khoản có quyền CREATEDB.
# Mỗi lần chạy tự tạo và xoá CSDL ekt_test_*, không dùng CSDL thật.
$env:TEST_DATABASE_CONNECTION = 'Host=127.0.0.1;Port=5432;Database=postgres;Username=<user>;Password=<mật khẩu>'
dotnet test

# Giao diện (Playwright)
cd ui
npx playwright install chromium
npm test
```

Các kiểm thử dùng R2 cần thêm `TEST_S3_ENDPOINT`, `TEST_S3_BUCKET`, `TEST_S3_ACCESS_KEY`, `TEST_S3_SECRET_KEY` trỏ tới một bucket thử nghiệm riêng. Thiếu các biến này thì các kiểm thử lưu trữ báo lỗi rõ ràng, phần còn lại vẫn chạy. Kiểm thử BKT nằm ở `tests/ApiTests/KnowledgeTracingTests.cs`.

## Chạy đánh giá mô hình

Công cụ `tools/MlEval` sinh học sinh mô phỏng và so sánh BKT với các phương pháp đơn giản (hằng số, lần gần nhất, trung bình, quy tắc hiện tại) ở hai nhiệm vụ: dự đoán lần đánh giá kế tiếp và chọn kỹ năng cần ôn.

```powershell
# Tham số: <tệp kết quả> <số hạt giống, mặc định 30>
dotnet run --project tools/MlEval -- docs/ml/danh-gia-mo-hinh.md 30
```

Kết quả trên dữ liệu mô phỏng, kèm hạn chế, nằm ở `docs/ml/danh-gia-mo-hinh.md`.

## Triển khai

`compose.yaml` và `compose.https.yaml` chạy backend, giao diện (nginx) và PostgreSQL. Hướng dẫn từng bước cho VPS: `docs/deploy/VPS.md`.

## Cấu trúc thư mục

```
src/
  Host/            Điểm vào và cấu hình
  Contracts/       Hợp đồng công khai giữa các module
  Modules/         Identity, Classroom, Billing, ServiceAccess, Learning, Reporting
tests/ApiTests/    Kiểm thử API (xUnit)
tools/             MlEval (đánh giá mô hình), tiện ích CI và triển khai
ui/                Giao diện React + Playwright
docs/              ADR, đặc tả, tài liệu AI/ML, hướng dẫn triển khai
design-system/     Quy chuẩn thiết kế giao diện
```

## Tài liệu

| Chủ đề | Tệp |
|---|---|
| Thuật ngữ | `GLOSSARY.md` |
| Quyết định kiến trúc | `docs/adr/` |
| Yêu cầu nghiệp vụ | `docs/BA_Requirements_Keeptrack.md` |
| Đặc tả kỹ thuật | `docs/Technical_Spec_EducationKeeptrack.md` |
| Kịch bản AI | `docs/Kich_ban_AI_thong_nhat.md` |
| Cơ chế và đánh giá AI/ML | `docs/ml/` |
| Triển khai VPS | `docs/deploy/VPS.md` |
| Ghi chú phát triển chi tiết từng tính năng (tiếng Anh) | `docs/ghi-chu-phat-trien.md` |

## Demo

Video demo: _(điền đường dẫn video của nhóm tại đây)_

## Giấy phép

Phát hành theo giấy phép MIT, xem tệp `LICENSE`.
