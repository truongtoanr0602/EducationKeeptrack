# 02 – Câu hỏi kiến trúc (kèm câu trả lời và chỗ chỉ trong code)

## A. Tổng quan

**Q1. Hệ thống dùng kiến trúc gì?**
Modular monolith: **một** ứng dụng .NET 10 (một tiến trình, một lần deploy) nhưng chia thành **6 module** độc lập về dữ liệu và luật nghiệp vụ:

| Module | Trách nhiệm | Thư mục | Schema CSDL |
|---|---|---|---|
| Identity | Đăng ký, đăng nhập, phiên, email, Admin 2FA | `src/Modules/Identity` | `identity` |
| ServiceAccess | Kỳ dịch vụ, duyệt kích hoạt, hạn mức AI | `src/Modules/ServiceAccess` | `service_access` |
| Classroom | Lớp, học sinh, ghi danh, lịch, buổi, điểm danh | `src/Modules/Classroom` | `classroom` |
| Billing | Đơn giá, học phí, phiếu thu, công nợ, bảo lưu, QR | `src/Modules/Billing` | `billing` |
| Learning | Đánh giá, chấm bài, câu hỏi, đề, kỹ năng, cá nhân hoá | `src/Modules/Learning` | `learning` |
| Reporting | Báo cáo tháng, xem trước, xuất PDF, tải | `src/Modules/Reporting` | `reporting` |

Ghép lại ở `src/Host/Program.cs`: dòng 29-40 đăng ký các module (`AddClassroomModule`, `AddBillingModule`…), dòng 128 trở đi gắn endpoint (`MapClassroom`, `MapBilling`…).

**Q2. Tại sao không làm microservices?**
Một nhóm nhỏ, một VPS 4 GB RAM: microservices tốn hạ tầng (nhiều tiến trình, message broker, nhiều lần deploy) mà không mang lại lợi ích ở quy mô này. Modular monolith vẫn giữ **ranh giới rõ** (mỗi module một schema, chỉ nói chuyện qua `src/Contracts`), nên sau này tách một module ra thành service riêng thì chỉ cần thay phần cài đặt của interface.

**Q3. Mỗi module tổ chức bên trong thế nào?**
Theo lớp:
- `Domain/`: thực thể và luật nghiệp vụ, không phụ thuộc CSDL (ví dụ `Billing/Domain/SessionCharge.cs`, `Learning/Domain/Mastery/KnowledgeTracing.cs`).
- `Application/`: các service điều phối use case (ví dụ `Billing/Application/PaymentService.cs`).
- `Infrastructure/`: EF Core DbContext, repository, R2, Chromium, worker nền.
- `<Module>Module.cs` / `*Endpoints.cs`: đăng ký DI và khai báo API (Minimal API).

**Q4. Công nghệ chính?**
- Backend: .NET 10 Minimal API, EF Core 10 + Npgsql (PostgreSQL 18), ASP.NET Identity, Playwright/Chromium để in PDF, AWS S3 SDK trỏ vào Cloudflare R2, Anthropic SDK (tuỳ chọn).
- Frontend: React 19 + TypeScript 5.9 + Vite 7, Radix Dialog + vaul (popup trên điện thoại).
- Kiểm thử: xUnit (435 test API chạy với PostgreSQL thật), Playwright E2E (desktop + mobile).
- Triển khai: Docker Compose (`db`, `migrate`, `backend`, `ui`/nginx + TLS), xem `compose.yaml`, `docs/deploy/VPS.md`.

**Q5. Frontend nói chuyện với backend thế nào?**
SPA React gọi REST JSON qua `ui/src/api.ts` (hàm `api<T>()`), cookie cùng domain (`credentials: "same-origin"`), tự lấy và gắn `X-CSRF-TOKEN` cho mọi lệnh ghi. Điều hướng bằng hash (`#/classes/...`) trong `ui/src/router.ts`. Trên production, nginx phục vụ UI và chuyển `/api` vào backend.

## B. Giao tiếp giữa các module

**Q6. Module này lấy dữ liệu module kia bằng cách nào?**
Hai cách, đều qua `src/Contracts/`:
1. **Đọc đồng bộ qua interface.** Ví dụ Billing cần thông tin buổi học thì gọi `IClassroomBillingSource` (`src/Contracts/ClassroomBillingSource.cs`); Classroom cài đặt nó ở `Classroom/Infrastructure/ClassroomBillingSource.cs`. Reporting đọc 3 module qua `IClassroomReportSource`, `ILearningReportSource`, `IBillingReportSource` (`src/Contracts/ReportSources.cs`).
2. **Sự kiện bất đồng bộ qua Outbox.** Thay đổi buổi học hoặc điểm danh ghi `SessionChange` vào bảng outbox cùng giao dịch; `ClassroomChangeDispatcher` (BackgroundService) gửi sang mọi `IClassroomChangeHandler`, trong đó có `BillingClassroomHandler` (`Billing/Application/BillingService.cs:162`).
Không module nào truy vấn trực tiếp bảng của module khác.

**Q7. Outbox pattern là gì, sao phải dùng?**
Nếu lưu điểm danh xong rồi mới gọi Billing, mà Billing lỗi hoặc máy chết giữa chừng, thì học phí sai và không ai biết. Outbox ghi "sự kiện cần gửi" **trong cùng giao dịch** với dữ liệu, nên hoặc cả hai cùng lưu, hoặc không cái nào lưu. Worker nền gửi lại cho tới khi thành công (at-least-once), bên nhận chống trùng bằng `EventId` và `SessionVersion`. Code: `ClassroomChangeDispatcher.cs:47-66`. Dispatcher còn dùng `pg_try_advisory_xact_lock` để hai worker không xử lý cùng một buổi, và không cho phiên bản mới vượt phiên bản cũ đang lỗi (dòng 59).

**Q8. Reporting tổng hợp số liệu 3 module, làm sao chắc số liệu nhất quán?**
`ReportSourceCoordinator.CaptureAsync` (`Reporting/Application/ReportSourceCoordinator.cs:11`) chụp cả 3 nguồn, mỗi nguồn kèm một **Stamp** (băm nội dung). Trước khi xuất và trước khi chốt PDF, `ValidateAsync` (dòng 20) so lại stamp; lệch thì trả 409 và bắt xem trước lại.

## C. Cơ sở dữ liệu

**Q9. Thiết kế CSDL thế nào?**
Một PostgreSQL, **6 schema** (mỗi module một schema, một DbContext riêng, ví dụ `BillingDatabase.cs`). Migration riêng từng module trong `Infrastructure/Migrations`. Container `migrate` chạy `--migrate` trước; backend **từ chối khởi động** nếu còn migration chưa chạy (`Program.cs:80-90`).

**Q10. Xử lý hai người sửa cùng lúc (concurrency) thế nào?**
Optimistic concurrency: các thực thể có trường `Version` đánh dấu `IsConcurrencyToken()` (ví dụ `BillingDatabase.cs:41`, `ClassroomDatabase.cs:34`). Client gửi kèm version đang thấy; nếu đã có người sửa trước thì trả **409**, UI báo "đã thay đổi, tải lại". Với các thao tác tiền bạc và xuất PDF còn dùng advisory lock của PostgreSQL.

**Q11. Tiền lưu kiểu gì?**
`decimal` với `HasPrecision(18, 0)` (VND không có phần lẻ), ví dụ `BillingDatabase.cs:83`. Không dùng `double` để tránh sai số làm tròn.

**Q12. Dữ liệu của giáo viên này có lẫn sang giáo viên khác không?**
Mọi bảng nghiệp vụ có `OwnerId`; mọi truy vấn lọc theo `OwnerId` lấy từ phiên đăng nhập (claim `NameIdentifier`), không bao giờ lấy từ request. Có test riêng kiểm tra giáo viên khác nhận 404 (ví dụ `ExportFreshnessTests.Another_teacher_cannot_list_the_exports`).

## D. Bảo mật

**Q13. Xác thực thế nào? Có dùng JWT không?**
Không dùng JWT: dùng **cookie phiên** `ekt.session` (HttpOnly, SameSite=Strict, Secure) + **bảng phiên trong CSDL** (`Identity/Infrastructure/SessionService.cs`). Ưu điểm so với JWT: thu hồi được ngay (đăng xuất, đổi mật khẩu, Admin khoá), JavaScript không đọc được cookie. ADR: `docs/adr/0002-identity-and-sessions.md`.

**Q14. Phân quyền?**
- Vai trò: `Teacher` / `Admin` (gán ở `SessionService.cs:~25`). Endpoint nhóm khai báo `RequireAuthorization(p => p.RequireRole("Teacher"))`, ví dụ `ClassroomModule.cs:34`, `AdminEndpoints.cs:13`.
- Quyền theo dịch vụ: endpoint filter gọi `IAccountAccess` (`AccessPolicy.cs`): GET cần `CanRead`, ghi cần `CanWrite` (`ClassroomModule.cs:35-41`).
- Admin **không** có endpoint đọc lớp hay học sinh: tách quyền theo thiết kế.

**Q15. Chống CSRF?**
Middleware ở `Program.cs:119-131`: mọi request ghi tới `/api` phải có antiforgery token hợp lệ; client lấy token từ `GET /api/auth/csrf` (`AuthEndpoints.cs:21`) và gắn header `X-CSRF-TOKEN` (`ui/src/api.ts:49`). Thêm SameSite=Strict cho cookie.

**Q16. Chống dò mật khẩu / dò email?**
Khoá 15 phút sau 5 lần sai (`IdentityModule.cs:20-21`); đăng ký email đã tồn tại trả cùng phản hồi với email mới (`AccountEndpoints.cs:33-39`); quên mật khẩu không tiết lộ email có tồn tại hay không. Admin bắt buộc TOTP, chống dùng lại mã trong 3 phút (`AuthEndpoints.cs:38-55`).

**Q17. File riêng tư (ảnh bài làm, PDF) bảo vệ thế nào?**
Lưu trên R2 **private bucket**; muốn xem phải xin **token có hạn**, gắn với chủ sở hữu và đối tượng (`Reporting/Infrastructure/DownloadTokens.cs`, `Learning/Infrastructure/PhotoTokens.cs`). Endpoint tải còn kiểm tra lại quyền tài khoản tại thời điểm tải.

## E. AI

**Q18. AI dùng ở đâu, thật hay giả?**
Hai chỗ, đều qua interface nên đổi được cách cài đặt:
- Gợi ý nhận xét báo cáo tháng: `Reporting/Application/IAiCommentEngine.cs`, cài đặt `SimulationAiCommentEngine.cs` hoặc `ClaudeAiCommentEngine.cs`.
- Đề xuất chấm bài từ ảnh theo rubric: `Learning/Application/IAiGradingEngine.cs`, cài đặt `SimulationAiGradingEngine.cs` hoặc `ClaudeAiGradingEngine.cs`.

Có khoá `ANTHROPIC_API_KEY` thì dùng Claude, không có thì dùng bản mô phỏng (chọn trong `ReportingModule.cs` / `LearningModule.cs`). Production hiện chạy bản mô phỏng.

**Q19. Gửi dữ liệu học sinh cho AI có an toàn không?**
Nhận xét: chỉ gửi số liệu ẩn danh, gọi học sinh là `[HS]`, không gửi tên học sinh hay lớp (`ClaudeAiCommentEngine.Facts`); tên được ghép lại sau ở server (`Clean`). Kết quả AI **luôn là đề xuất**, giáo viên phải xác nhận.

**Q20. Hạn mức AI tính thế nào?**
`ServiceAccess/Application/AiQuotaLedger.cs`: `ReserveAsync` giữ chỗ (có `requestKey` chống trùng) → gọi AI → `CommitAsync` trừ lượt, hoặc `ReleaseAsync` trả lại nếu lỗi. Dùng ở `LearningService.cs:217-257`, `DraftService` (nhận xét). Admin cấp hạn mức theo kỳ (`AdminEndpoints.cs:34`).

**Q21. "Cá nhân hoá" dùng thuật toán gì?**
**Bayesian Knowledge Tracing** 2 trạng thái (`Learning/Domain/Mastery/KnowledgeTracing.cs`). Tham số `PInit, PLearn, PGuess, PSlip` (mặc định 0.30 / 0.20 / 0.20 / 0.10). Mỗi bài đã xác nhận (n câu, đúng k) là một quan sát nhị thức; `Update` tính xác suất "đã biết" sau bài, `Advance` cộng xác suất học được trước bài sau. Kế hoạch ôn tập: `SkillPriority.cs` (ưu tiên kỹ năng), `PlanDrafter.cs` (dựng nháp), giáo viên duyệt (`ReviewPlanService.ApproveAsync`).

## F. Triển khai

**Q22. Triển khai ở đâu, thế nào?**
VPS Ubuntu, Docker Compose với `compose.yaml` + `compose.https.yaml`: `db` (PostgreSQL 18), `migrate` (chạy một lần), `backend` (.NET + Chromium), `ui` (nginx, TLS Let's Encrypt). PDF lưu trên Cloudflare R2, email qua SMTP Gmail. Cập nhật: `git pull` → `docker compose ... up -d --build`. Tài liệu: `docs/deploy/VPS.md`.

**Q23. Cấu hình bí mật để ở đâu?**
File `.env` trên VPS (quyền 600, không commit); `compose.yaml` đọc biến (`R2_*`, `S3_*`, `SMTP_*`, `ANTHROPIC_API_KEY`) và truyền vào backend dạng `Section__Key`. `.env.example` là mẫu không có giá trị thật.
