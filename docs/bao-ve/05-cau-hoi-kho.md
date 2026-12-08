# 05 – Câu hỏi khó / câu hỏi "bẫy"

## Đồng thời & toàn vẹn dữ liệu

**Hai giáo viên (hoặc hai tab) cùng sửa một thứ thì sao?**
Optimistic concurrency bằng trường `Version` (`IsConcurrencyToken`). Ai lưu sau với version cũ nhận 409 và phải tải lại. Ví dụ phiếu thu: `PaymentService.cs:41` so `ledger.Version` với `input.Version`.

**Bấm "Ghi nhận đã thu" hai lần, hoặc mạng rớt rồi bấm lại, có bị ghi 2 lần không?**
Không. Mỗi lệnh có `idempotencyKey` do client sinh (`crypto.randomUUID()`); server thấy key đã dùng thì trả lại kết quả cũ (`PaymentService.cs:49-53`). Xuất PDF cũng vậy (`ExportService.cs:17-23`, UI giữ key trong `MonthlyReports.tsx:76`).

**Điểm danh lưu rồi nhưng tính học phí lỗi thì sao?**
Outbox: sự kiện nằm trong CSDL cùng giao dịch, worker gửi lại tới khi thành công (luồng 3). Bên Billing chống xử lý trùng nhờ `SessionVersion`.

**Hai bản backend chạy song song có xử lý trùng sự kiện không?**
`pg_try_advisory_xact_lock` theo buổi học (`ClassroomChangeDispatcher.cs:54`) và theo lớp ở Billing: tại một thời điểm chỉ một worker xử lý một buổi hoặc một lớp.

**Đổi đơn giá giữa tháng có làm sai tiền các buổi trước không?**
Không. Đơn giá có **ngày hiệu lực**; mỗi buổi lấy đơn giá hiệu lực tại ngày học và lưu lại `RateId`, `UnitPriceVnd` trong `SessionCharge` (`Domain/SessionCharge.cs:14-24`). ADR 0004.

**Số liệu đổi trong lúc đang dựng PDF?**
`ExportService` kiểm tra stamp 3 lần: khi nhận lệnh, sau khi dựng PDF, và trong khoá trước khi chốt. Lệch thì không công bố PDF, trả 409.

## Bảo mật

**Sao không dùng JWT?** Cookie HttpOnly + phiên trong CSDL thu hồi được ngay và JavaScript không đọc được (chống XSS lấy token). JWT phải chờ hết hạn mới vô hiệu. ADR 0002.

**Có chống SQL Injection không?** Toàn bộ truy vấn qua EF Core LINQ (tham số hoá). Chỗ SQL tay dùng `SqlQuery($"...")` dạng interpolated, EF tự chuyển thành tham số (`ClassroomChangeDispatcher.cs:54`).

**XSS?** React tự escape. PDF dựng từ HTML có hàm escape `E(...)` trong `ReportHtmlTemplate.cs`. API trả header `X-Content-Type-Options: nosniff` (`Program.cs:121`).

**Học sinh làm bài không đăng nhập, có bị phá không?** Link có token khó đoán; cookie riêng `ekt.exam` chỉ gửi trong `/api/exam-take`; giới hạn 300 request/phút (`LearningModule.cs:62-64`); chỉ làm được khi đề đang mở.

**Admin có xem được dữ liệu học sinh không?** Không. Nhóm `/api/admin` chỉ có endpoint dịch vụ (`AdminEndpoints.cs`); các nhóm lớp, học phí yêu cầu vai trò `Teacher`.

**Lộ khoá R2 / SMTP?** Bí mật chỉ nằm trong `.env` trên VPS (quyền 600), không commit; log không ghi khoá (xem `S3ReportStore.Failed`).

## AI

**AI chấm sai thì sao?** AI chỉ đề xuất kèm độ tin cậy và cảnh báo; giáo viên xác nhận mới thành kết quả. Có nút "chấm thủ công" (`/ai-fallback`, `LearningModule.cs:134`).

**Production có đang gọi AI thật không?** Hiện không: chạy bản mô phỏng (`Simulation*Engine`) vì chưa đặt khoá. Code tích hợp Claude đã có và có test (`ClaudeAiCommentEngineTests`, `ClaudeAiGradingEngineTests`). Chỉ cần đặt `ANTHROPIC_API_KEY` là chuyển sang Claude.

**BKT khác gì lấy điểm trung bình?** Trung bình coi mọi bài như nhau. BKT mô hình hoá việc **học dần** (PLearn), **đoán mò** (PGuess) và **sơ ý** (PSlip), nên một bài sai sau nhiều bài đúng không kéo tụt mức nắm vững quá mạnh, và bài gần đây phản ánh đúng tiến bộ hơn.

## Kiểm thử

**Kiểm thử thế nào?**
- 435 test API (xUnit) chạy trên PostgreSQL thật qua `TestApplication.cs` (WebApplicationFactory), kiểm tra cả luồng, quyền và đồng thời. Lần chạy gần nhất: 411 đạt; 24 ca thuộc nhóm R2/PDF cần bucket R2 thử nghiệm (`TEST_S3_*`) nên không chạy được trên máy cá nhân.
- E2E Playwright `ui/e2e/*.spec.ts` chạy cả giao diện máy tính và điện thoại.

**Test nào thể hiện tính đồng thời?** `ReportExportTests.Export_concurrent_requests_and_expired_lease_never_publish_two_results`, các test `Receipt…` với idempotency key.

## Triển khai & vận hành

**Deploy thế nào, có CI/CD không?** Docker Compose trên VPS: `git pull` → `docker compose -f compose.yaml -f compose.https.yaml up -d --build`. Container `migrate` chạy migration trước; backend không khởi động nếu còn migration chưa chạy. Repo chưa có pipeline CI tự động. Đó là một hướng phát triển.

**Sao lưu dữ liệu?** Script `tools/deploy/backup.sh` chạy bằng cron hằng ngày lúc 02:30, giữ 14 ngày; khôi phục bằng `tools/deploy/restore.sh` (quy trình trong `docs/deploy/VPS.md`, mục sao lưu). PDF nằm trên R2, không nằm trong bản sao PostgreSQL. (Kiểm tra trước buổi bảo vệ: cron đã bật trên VPS chưa: `crontab -l`.)

**Sự cố thực tế đã gặp?** Xuất PDF trên production lỗi 403 do gõ sai tên bucket R2 (`ekr-` thay vì `ekt-`). Đã tìm ra bằng cách gọi thử R2 với cùng khoá, sửa `.env`, và thêm log mã lỗi R2 (`S3ReportStore.cs`) để lần sau chẩn đoán nhanh.

## Hạn chế (nên tự nói trước)
- Chưa có CI/CD tự động; các test R2 cần bucket thử nghiệm riêng.
- AI production đang ở chế độ mô phỏng.
- Không xác nhận tự động tiền về tài khoản (không tích hợp API ngân hàng); giáo viên tự đối soát.
- Outbox của Billing (`TuitionChange`) và Learning (`LearningResultChange`) đã có hạ tầng gửi nhưng chưa có module nào đăng ký nhận. Đó là điểm mở rộng.
- Một VPS, chưa có dự phòng (high availability).

## Câu hỏi về vai trò nhóm
Chuẩn bị trước: mỗi thành viên phụ trách module nào, tự giải thích được ít nhất 1 luồng trong [04-luong-file-qua-file.md](04-luong-file-qua-file.md) mà không cần nhìn.
