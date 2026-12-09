# 01 – Kịch bản demo (đăng ký → dùng hết các chức năng)

Trang: https://ekt.tqtautos.id.vn (hoặc local `npm run dev` ở `ui/`, backend `dotnet run --project src/Host`).

Chuẩn bị trước buổi bảo vệ:
- Một **email thật** để đăng ký trực tiếp (nhận được thư xác minh), hoặc một tài khoản giáo viên đã kích hoạt sẵn để tiết kiệm thời gian.
- Tài khoản **Admin** + ứng dụng xác thực (Google Authenticator) trên điện thoại để duyệt kích hoạt.
- Một ảnh QR ngân hàng **không vuông** (ảnh chụp màn hình app ngân hàng) để demo cắt ảnh.
- Một ảnh bài làm của học sinh để demo chấm bài từ ảnh.

Mỗi bước: **Làm gì** → **Nói gì** → **Code ở đâu**.

### Trả lời nhận xét của giáo viên hướng dẫn (làm lại giao diện, 12/2026)

| Nhận xét | Demo ở đâu | Code |
|---|---|---|
| Xem lại UX tạo lịch | Bước 8: mỗi thứ một dòng, chip giờ + thời lượng, lịch tuần sống bên cạnh, báo trùng giờ ngay | `ScheduleEditor.tsx`, `schedule-calendar.ts` |
| Tiền có dấu phân cách phần nghìn | Bước 10: ô tiền hiện `1.500.000`, đọc thành chữ, bàn phím số | `ui/money-field.tsx`, `money-input.ts` |
| Thông báo trong các thao tác | Mọi bước: toast "Đã …" thống nhất, lỗi nằm dưới đúng ô, hỏi xác nhận trong app | `ui/notify.ts`, `ui/confirm.tsx`, `ui/field-errors.tsx` |
| Ưu tiên điện thoại | Bước 17: 5 tab dưới đáy, nút "+", popup thành ngăn kéo, nút ≥ 44px | `App.tsx`, `QuickActions.tsx`, `ui/popup.tsx` |
| Nhập nhầm số tiền không có đường lui | Bước 10: bước xem lại trước khi lưu, Hoàn tác 10 giây, Sửa/Huỷ phiếu có lý do | `PaymentSheet.tsx`, `ReceiptCorrection.tsx` |
| Xem số lần thanh toán, sửa trong popup | Bước 10: popup thu tiền của từng em: "Số lần thu", "Các lần thu tiền" | `PaymentSheet.tsx` |

Nguyên tắc thiết kế chung: `design-system/education-keeptrack/MASTER.md` (làm bằng skill UI UX Pro Max).

---

## Bước 1. Đăng ký tài khoản giáo viên
- **Làm:** Trang đăng nhập → "Đăng ký" → nhập email, mật khẩu ≥ 12 ký tự.
- **Nói:** "Mật khẩu kiểm tra bằng bộ kiểm tra của ASP.NET Identity. Nếu email đã tồn tại, hệ thống vẫn trả cùng một câu trả lời và gửi thư báo cho chủ email, để người ngoài không dò được email nào đã đăng ký."
- **Code:**
  - UI: `ui/src/Register.tsx`
  - API: `POST /api/auth/register` → `src/Modules/Identity/Endpoints/AccountEndpoints.cs:18`
  - Cấu hình mật khẩu, khóa tài khoản: `src/Modules/Identity/IdentityModule.cs:16-22` (12 ký tự, sai 5 lần khóa 15 phút)
  - Gửi email: `Infrastructure/SmtpEmailSender.cs` (có SMTP) hoặc `LogEmailSender.cs` (môi trường dev)

## Bước 2. Xác minh email
- **Làm:** Mở thư → bấm link.
- **Nói:** "Link chứa token dùng một lần; dùng xong là hết hiệu lực. Chưa xác minh thì đăng nhập được nhưng mọi chức năng bị chặn với trạng thái `unverified`."
- **Code:** `POST /api/auth/verify-email` → `AccountEndpoints.cs:49`, token ở `Infrastructure/EmailTokens.cs`; trạng thái `unverified` ở `src/Modules/ServiceAccess/Application/AccessPolicy.cs:14`.

## Bước 3. Đăng nhập
- **Làm:** Nhập email + mật khẩu.
- **Nói:** "Đăng nhập tạo một **phiên lưu trong CSDL** và cookie `ekt.session` (HttpOnly, SameSite=Strict, Secure). Mỗi request kiểm tra phiên còn hạn: giáo viên 2 giờ không hoạt động hoặc 24 giờ tuyệt đối; Admin 30 phút / 8 giờ và bắt buộc mã 2 bước (TOTP)."
- **Code:**
  - UI: `ui/src/Login.tsx`; client gọi API: `ui/src/api.ts` (tự gắn header `X-CSRF-TOKEN`)
  - `POST /api/auth/login` → `src/Modules/Identity/Endpoints/AuthEndpoints.cs:26`
  - Tạo phiên + vai trò Teacher/Admin: `Infrastructure/SessionService.cs:10` (claim role ở dòng ~25)
  - Kiểm tra phiên mỗi request: `SessionService.ValidateAsync` (`SessionService.cs:31`)
  - Cookie: `IdentityModule.cs:35-42`

## Bước 4. Kích hoạt dịch vụ (giáo viên gửi yêu cầu, Admin duyệt)
- **Làm (giáo viên):** Trang "Tài khoản" → thấy trạng thái *chờ kích hoạt* → gửi yêu cầu thanh toán dịch vụ (quét QR của Admin).
- **Làm (Admin, cửa sổ ẩn danh):** đăng nhập Admin + mã TOTP → "Giáo viên" → chọn yêu cầu → duyệt, cấp kỳ sử dụng (số ngày) và hạn mức AI.
- **Nói:** "Quyền dùng hệ thống tính theo **kỳ dịch vụ**. Trạng thái: `unverified` → `pending` → `active` → `expired` (hết hạn vẫn được **xem**, không được **sửa**). Admin chỉ quản lý dịch vụ, không xem được lớp, học sinh hay học phí của giáo viên."
- **Code:**
  - UI giáo viên: `ui/src/Service.tsx`, `ui/src/AccountSettings.tsx`; UI Admin: `ui/src/Admin.tsx`, `AdminTeacher.tsx`, `AdminPeriods.tsx`
  - `POST /api/service/payment-requests` → `src/Modules/ServiceAccess/ServiceEndpoints.cs:15` → `Application/ServiceDesk.cs:32`
  - Duyệt: `POST /api/admin/payment-requests/{id}/approve` → `AdminEndpoints.cs:24` → `Application/ServiceAdministration.cs:109`
  - Tính trạng thái: `Application/AccessPolicy.cs:10-27`

## Bước 5. Thiết lập lần đầu (3 bước)
- **Làm:** Màn "Thiết lập": (1) tạo lớp, (2) tài khoản nhận tiền, (3) thêm học sinh.
- **Code:** `ui/src/Setup.tsx`, `SetupCard.tsx`, `setup-progress.ts`; route `#/setup/1..3` ở `ui/src/router.ts`.

## Bước 6. Tạo lớp
- **Làm:** "Lớp học" → "Tạo lớp mới" → tên, môn.
- **Code:** `ui/src/CreateClass.tsx` → `POST /api/classes` → `src/Modules/Classroom/ClassroomModule.cs:49` → `Application/ClassroomService.cs:15`. Bảng: `classroom."Classes"` (entity `Domain/TeacherClass.cs`).

## Bước 7. Học sinh & ghi danh
- **Làm:** Tab "Học sinh" → thêm 1 em; demo **dán danh sách** nhiều em một lần.
- **Nói:** "Học sinh là của giáo viên, ghi danh (enrollment) nối học sinh với lớp, có ngày bắt đầu; một em học được nhiều lớp."
- **Code:** `ui/src/Roster.tsx`, `StudentForm.tsx`, `PasteStudents.tsx`, `student-paste.ts` → `RosterEndpoints.cs:33` (`POST /api/students`), `:42` (`POST /api/classes/{id}/enrollments`) → `Application/RosterService.cs:46, :67`.

## Bước 8. Lịch học & buổi học
- **Làm:** Trong lớp, tab "Lịch" → "Thiết lập lịch tuần" → bật Thứ 2 và Thứ 4 → bấm chip giờ 18:00 và chip "1 giờ 30" → "Đặt giờ … cho các ngày đã chọn" → chọn số tuần → Lưu. Thử tắt một ngày rồi bấm **Hoàn tác**. Thử đặt trùng giờ một lớp khác để thấy cảnh báo.
- **Nói:** "Mỗi thứ là một dòng, chọn giờ bằng chip chứ không gõ tay. Bên cạnh là lịch tuần cập nhật ngay, có cả các lớp khác nên trùng giờ thấy liền; trên điện thoại lịch này nằm trong dải 'Xem lịch tuần' phía trên nút Lưu. Lưu lịch là sinh luôn các buổi cho N tuần, không cần bước 'Tạo buổi' riêng."
- **Code:** `ui/src/ScheduleEditor.tsx`, `schedule-calendar.ts` (`startChips`, `slotProblems`), `Sessions.tsx`, `schedule-overlap.ts` → `SessionEndpoints.cs:24` (`PUT /schedule`), `:26` (`POST /sessions/generate`) → `Application/SessionService.cs:96, :118`.

## Bước 9. Điểm danh → học phí tự tính
- **Làm:** Ở "Hôm nay", mở một buổi → điểm danh có mặt / vắng có phép → Lưu: toast "Đã lưu điểm danh …" có nút **Hoàn tác** 10 giây. Sang tab "Học phí" thấy tiền tự cập nhật.
- **Nói:** "Điểm danh nằm ở module Classroom, học phí ở module Billing. Hai module **không gọi thẳng** nhau: Classroom ghi một sự kiện vào bảng outbox **trong cùng giao dịch**, một tiến trình nền đẩy sự kiện sang Billing để tính tiền. Vì vậy không bao giờ có chuyện điểm danh lưu rồi mà sự kiện bị mất."
- **Code:** xem chi tiết luồng 3 trong [04-luong-file-qua-file.md](04-luong-file-qua-file.md).
  - UI: `ui/src/AttendanceBoard.tsx`, `SessionStatusForm.tsx`
  - `SessionService.cs:155` (điểm danh nhiều em), `:182` (ghi `SessionChange`)
  - Tiến trình nền: `Classroom/Infrastructure/ClassroomChangeDispatcher.cs`
  - Nhận ở Billing: `Billing/Application/BillingService.cs:76` (`ApplyEventAsync`), `:162` (handler)

## Bước 10. Đơn giá, thu tiền, công nợ
- **Làm:** Tab "Học phí" → chọn lớp → đặt **đơn giá/buổi** có hiệu lực từ ngày → bấm một học sinh còn nợ để mở popup thu tiền (Phải thu / Đã thu / Còn nợ, **"Số lần thu: N lần"**, danh sách "Các lần thu tiền") → gõ số tiền (thấy `1.500.000` và chữ "Một triệu năm trăm nghìn đồng"), chọn Tiền mặt / Chuyển khoản → **xem lại** → Ghi nhận → toast có **Hoàn tác**. Sau đó bấm **Sửa** một phiếu: nhập lý do, xem trước/sau. Phiếu đã huỷ vẫn hiện, gạch ngang kèm lý do. Demo thêm **ghi nhận hàng loạt**.
- **Nói:** "Đơn giá có ngày hiệu lực: đổi giá không làm thay đổi tiền các buổi trước đó (ADR 0004). Nhập nhầm tiền có ba lớp bảo vệ: bước xem lại trước khi lưu, Hoàn tác 10 giây, và sửa/huỷ phiếu bằng **bút toán điều chỉnh** có lý do, không xóa dấu vết."
- **Code:** `ui/src/PaymentSheet.tsx`, `ui/money-field.tsx`, `money-input.ts`, `Tuition.tsx`, `RateForm.tsx`, `ReceiptForm.tsx`, `BulkReceipt.tsx`, `ReceiptCorrection.tsx`, `CashflowStatistics.tsx` → `BillingModule.cs:38` (rates), `:107` (payments), `:54` (corrections) → `Application/PaymentService.cs:41`, `ReceiptCorrections.cs`, `StatisticsService.cs`. ADR: `docs/adr/0004-billing-effective-rates.md`.

## Bước 11. QR thanh toán (VietQR / QR tĩnh, cắt ảnh)
- **Làm:** Tab "Học phí" → chọn lớp → "Tài khoản nhận tiền" → chọn ngân hàng, số TK → chọn **VietQR** hoặc **QR tĩnh** → tải ảnh không vuông → hệ thống **bắt cắt ảnh** → "Tạo QR mẫu". Ở học sinh: "Tạo yêu cầu chuyển khoản".
- **Nói:** "VietQR tạo **tại máy chủ** theo chuẩn EMVCo/NAPAS 247, có sẵn số tiền và nội dung; không gọi dịch vụ bên ngoài. QR tĩnh là ảnh của ngân hàng, không kèm số tiền nên hiện cảnh báo. Mã QR không xác nhận tiền đã về; giáo viên phải tự kiểm tra tài khoản rồi mới ghi nhận."
- **Code:** `ui/src/PaymentQr.tsx`, `QrCropper.tsx`, `png-image.ts`, `SampleQr.tsx` → `BillingModule.cs:87` (`POST /recipient`), `:89` (`/sample-qr`), `:56` (`/transfer-request`) → `Application/PaymentQrService.cs` (`ChooseAsync`) → `Infrastructure/LocalVietQrGenerator.cs` (`VietQrPayload.Build`, CRC-16).

### Bước 11b. Nhắc phụ huynh qua Zalo
- **Làm:** Trong popup "Yêu cầu chuyển khoản" của một em còn nợ, xem phần **Nhắc phụ huynh qua Zalo**: lời nhắc soạn sẵn (lớp, tên em, số tiền, tài khoản, nội dung chuyển khoản), sửa một chữ → "Mở chat Zalo 09…" (hoặc "Gửi qua Zalo…" trên điện thoại để gửi cả chữ lẫn ảnh QR) → "Đã gửi xong: ghi là đã nhắc hôm nay". Đóng popup: thẻ công nợ hiện "Đã nhắc phụ huynh ngày …".
- **Nói:** "Ứng dụng không tự nhắn: gửi tự động qua Zalo cần đăng ký doanh nghiệp và trả phí từng tin. Ứng dụng soạn sẵn lời nhắc và mã QR đúng số tiền, giáo viên gửi từ Zalo của mình; hệ thống chỉ ghi lại là đã nhắc (ADR 0010)."
- **Code:** `ui/src/ZaloReminder.tsx`, `zalo-reminder.ts` → `BillingModule.cs` (`GET/POST /reminders`) → `Application/ReminderService.cs`, bảng `billing."DebtReminders"`.

## Bước 12. Học tập: đánh giá, rubric, chấm bài từ ảnh
- **Làm:** Trong lớp, tab "Học tập" → mục "Tiến bộ" → "Đánh giá" → tạo bài tập + rubric → nhập kết quả một em → tải ảnh bài làm → "Chấm bằng AI" → giáo viên sửa/xác nhận.
- **Nói:** "AI chỉ **đề xuất**, giáo viên xác nhận mới thành kết quả. Mỗi lần gọi AI trừ hạn mức theo kiểu **giữ chỗ → xác nhận / hoàn lại**: lỗi thì không mất lượt. Ảnh lưu ở kho riêng tư, xem qua link có token."
- **Code:** `ui/src/Learning.tsx`, `SubmissionForm.tsx`, `EssayGrading.tsx` → `LearningModule.cs:112` (ảnh), `:131` (`/ai-grade`) → `Application/LearningService.cs:204` (`GradeWithAiAsync`: quota `:217`, gọi engine `:241`, commit `:244`, release `:257`) → `Infrastructure/SimulationAiGradingEngine.cs` hoặc `ClaudeAiGradingEngine.cs`; hạn mức: `ServiceAccess/Application/AiQuotaLedger.cs`.

## Bước 13. Chương trình, ngân hàng câu hỏi, đề kiểm tra
- **Làm:** Tab "Học tập" → mục "Nội dung" → "Chương trình lớp" (kỹ năng) → mục "Kiểm tra" → "Ngân hàng câu hỏi" (nhập Excel) → "Đề kiểm tra": tạo đề từ khung đề → mở đề, gửi link cho học sinh → học sinh làm bài (không cần tài khoản) → giáo viên chấm/xác nhận.
- **Code:** `ui/src/QuestionBank.tsx`, `Exams.tsx`, `ExamTake.tsx`, `Lessons.tsx` → `Learning/BankEndpoints.cs` (câu hỏi `:45`, nhập `:28`, đề `:75`, mở `:81`), `ExamTakeEndpoints.cs` (vào bằng token, `AllowAnonymous` + giới hạn tần suất) → `Application/ExamService.cs`, `ExamTakeService.cs`. ADR: `0006-student-exam-access.md`, `0007`, `0008`.

## Bước 14. Cá nhân hóa: hồ sơ năng lực & kế hoạch ôn tập
- **Làm:** Tab "Học tập" → mục "Tiến bộ" → "Hồ sơ năng lực" → xem mức nắm vững từng kỹ năng → "Kế hoạch ôn tập" → tạo nháp → duyệt.
- **Nói:** "Mức nắm vững tính bằng **Bayesian Knowledge Tracing**: mỗi kỹ năng có 2 trạng thái biết/chưa biết, cập nhật xác suất sau mỗi bài đã xác nhận. Kế hoạch ôn tập ưu tiên kỹ năng yếu và quan trọng; giáo viên duyệt trước khi dùng."
- **Code:** `ui/src/SkillResults.tsx`, `Progress.tsx`, `ReviewPlans.tsx`, `Personalization.tsx` → `CompetencyEndpoints.cs`, `ReviewPlanEndpoints.cs:32` (draft) → `Application/CompetencyService.cs`, `ReviewPlanService.cs:38` → `Domain/Mastery/KnowledgeTracing.cs`, `SkillPriority.cs`, `PlanDrafter.cs`.

## Bước 15. Báo cáo tháng PDF
- **Làm:** Tab "Báo cáo" (hoặc "Báo cáo lớp này" trong một lớp) → chọn lớp, học sinh, tháng → viết nhận xét (hoặc "Gợi ý AI") → **Xem trước** → **Xuất PDF** → **Tải**.
- **Nói:** "Xem trước chụp số liệu của 3 module kèm dấu vân tay (stamp). Khi xuất, hệ thống kiểm tra stamp: số liệu đổi thì bắt xem trước lại. PDF dựng bằng Chromium, lưu lên Cloudflare R2 riêng tư, tải về bằng link có hạn."
- **Code:** luồng 9 trong [04-luong-file-qua-file.md](04-luong-file-qua-file.md).

## Bước 16. Hôm nay, lịch tuần, thống kê nhiều lớp
- **Làm:** Tab "Hôm nay": mục **Việc cần làm** (bước thiết lập còn thiếu, số buổi chưa điểm danh/quá hạn kèm "Tới ngày cũ nhất", buổi theo lịch chưa tạo, lối tắt Học phí và Báo cáo). Bấm **Ctrl+K** (hoặc kính lúp) → gõ "nguyen" không dấu vẫn ra "Nguyễn".
- **Code (mới):** `Today.tsx` (`ToDo`), `QuickSearch.tsx`, `text-search.ts`.
- **Code:** `ui/src/Today.tsx`, `TodayCalendar.tsx`, `WeekCalendar.tsx` → `SessionEndpoints.cs:44-45` (`/api/today`) → `SessionService.cs:216, :233`; công nợ toàn bộ: `ui/src/Billing.tsx` → `/api/billing/debts` → `DebtService.cs:14`.

## Bước 17. Giao diện điện thoại
- **Làm:** F12 → chế độ điện thoại (375px): 5 tab dưới đáy (Hôm nay · Lớp · Học phí · Báo cáo · Tôi), nút **+** tạo nhanh, hộp thoại thành ngăn kéo từ dưới lên. Đang gõ form thêm học sinh thì tải lại trang: mở lại form thấy "Đã khôi phục bản nháp".
- **Nói:** "Giao diện làm lại theo hướng điện thoại trước; mọi nút ≥ 44px, kiểm tra tự động bằng axe ở 4 bề rộng 375/768/1024/1440."
- **Code:** `ui/src/App.tsx`, `QuickActions.tsx`, `ui/popup.tsx` (Radix Dialog trên máy tính, `vaul` Drawer trên điện thoại), `ui/draft.tsx`; ADR `0009-class-tabs-and-learning-areas.md` (thay phần điều hướng của ADR 0005). Test: `ui/e2e/*-a11y.spec.ts`.

## Bước 18. Đăng xuất / hết phiên
- **Nói:** "Hết phiên thì UI hiện đăng nhập lại ngay tại chỗ, **giữ nguyên dữ liệu đang nhập** (`ui/src/access.ts`)."
- **Code:** `POST /api/auth/logout` → `AuthEndpoints.cs:73` (thu hồi phiên trong CSDL).
