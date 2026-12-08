# 04 – Luồng "đi từ file nào qua file nào"

Mỗi luồng đọc từ trên xuống: **UI → API → Service → Domain/Infrastructure → CSDL / module khác**.
Đường dẫn backend tính từ `src/Modules/`.

---

## Luồng 1. Đăng ký → xác minh email
```
ui/src/Register.tsx
  └─ api("/auth/register","POST")                       ui/src/api.ts (gắn X-CSRF-TOKEN)
      └─ Program.cs:119  middleware kiểm tra antiforgery
          └─ Identity/Endpoints/AuthEndpoints.cs:19     group.MapAccountFlows()
              └─ Identity/Endpoints/AccountEndpoints.cs:18   POST /register
                  ├─ users.PasswordValidators            (luật ở IdentityModule.cs:16-22)
                  ├─ users.FindByEmailAsync              email đã có → gửi thư báo, trả 202 như thường
                  ├─ users.CreateAsync                   → bảng identity."AspNetUsers"
                  └─ SendVerification → Infrastructure/EmailTokens.cs → IEmailSender (SmtpEmailSender.cs)
ui/src/TokenAction.tsx (mở link trong thư)
  └─ POST /api/auth/verify-email → AccountEndpoints.cs:49 → EmailTokens.ConsumeAsync → EmailConfirmed = true
```

## Luồng 2. Đăng nhập → mỗi request sau đó
```
ui/src/Login.tsx
  └─ GET /api/auth/csrf (AuthEndpoints.cs:21) → POST /api/auth/login (AuthEndpoints.cs:26)
      ├─ UserManager.CheckPasswordAsync; sai → AccessFailedAsync (5 lần khoá 15')
      ├─ Admin: bắt buộc TOTP, chống dùng lại mã (dòng 38-55)
      └─ Identity/Infrastructure/SessionService.cs:10 CreateAsync
           → lưu bảng phiên identity (Sessions) + claim NameIdentifier, Role (Teacher/Admin), sid
           → SignInAsync("session") → cookie ekt.session (IdentityModule.cs:35-42)
Mỗi request sau:
  cookie → IdentityModule OnValidatePrincipal → SessionService.ValidateAsync (dòng 31)
     (phiên bị thu hồi? quá idle/absolute? SecurityStamp đổi? bị khoá?) → hợp lệ mới cho qua
  → RequireRole("Teacher") ở MapGroup → endpoint filter IAccountAccess (ServiceAccess/Application/AccessPolicy.cs)
```

## Luồng 3. Điểm danh → học phí tự tính (luồng liên module quan trọng nhất)
```
ui/src/AttendanceBoard.tsx
  └─ PUT /api/classes/{classId}/sessions/{id}/attendance        Classroom/SessionEndpoints.cs:34
      └─ Classroom/Application/SessionService.cs:155 MarkManyAsync
          ├─ cập nhật Attendance (Domain/Attendance.cs)
          └─ repository.Add(new SessionChange(..."attendance.changed"))  dòng 182   ← OUTBOX, cùng 1 SaveChanges
             (bảng classroom."SessionChanges", DispatchedAt = null)

Classroom/Infrastructure/ClassroomChangeDispatcher.cs   (BackgroundService, chạy nền)
  └─ ExecuteAsync: lấy sự kiện chưa gửi, sớm nhất của từng buổi
      └─ DispatchAsync (dòng 47): transaction + pg_try_advisory_xact_lock(sessionId)
          ├─ không vượt phiên bản cũ còn lỗi (dòng 59)
          ├─ foreach IClassroomChangeHandler → HandleAsync          (src/Contracts/ClassroomChange.cs)
          │    └─ Billing/Application/BillingService.cs:162 BillingClassroomHandler
          │         └─ BillingService.ApplyEventAsync (dòng 76)
          │              ├─ IClassroomBillingSource.ReadSessionAsync   (Classroom/Infrastructure/ClassroomBillingSource.cs)
          │              ├─ Billing/Domain/SessionCharge.cs:19 Apply(source, rate)   ← chọn đơn giá hiệu lực, tính phí từng em
          │              └─ TuitionLedger.Version++ , ghi billing outbox
          └─ change.Acknowledge() → DispatchedAt = now → Commit
Billing/Infrastructure/BillingWorker.cs: gửi tiếp TuitionChange cho ITuitionChangeHandler (điểm mở rộng)
UI ui/src/Tuition.tsx → GET /api/billing/classes/{id}/tuition (BillingModule.cs:48) → BillingService.ReportAsync (dòng 130)
```
Luật tính tiền: buổi `held` + học sinh `present` → tính theo đơn giá hiệu lực tại ngày học; buổi huỷ hoặc vắng có phép → 0 (`BillingService.cs:149`).

## Luồng 4. Ghi nhận đã thu tiền
```
ui/src/ReceiptForm.tsx (hoặc BulkReceipt.tsx cho nhiều em, bulk-receipts.ts)
  └─ POST /api/billing/classes/{id}/payments  { studentId, amount, idempotencyKey, version }   BillingModule.cs:107
      └─ Billing/Application/PaymentService.cs:41 RecordAsync
          ├─ IClassroomBillingSource.ReadClassAsync    (lớp + học sinh có thật, thuộc giáo viên)
          ├─ repository.WithClassLockAsync              (khoá theo lớp, tránh 2 phiếu cùng lúc)
          ├─ trùng idempotencyKey → trả lại phiếu cũ (gửi lại sau mất mạng không ghi 2 lần)
          ├─ ledger.Version != input.Version → 409 "Công nợ đã thay đổi"
          └─ Domain/Receipt.cs + TuitionLedger → billing."Receipts"
Sửa sai: ReceiptCorrection.tsx → POST /payments/{receiptId}/corrections (BillingModule.cs:54) → Application/ReceiptCorrections.cs
```

## Luồng 5. Tài khoản nhận tiền + chế độ QR + cắt ảnh
```
ui/src/PaymentQr.tsx  RecipientSettings
  ├─ chọn file ảnh → ui/src/png-image.ts readPicture → needsCrop (tỉ lệ ngoài 0.9-1.1?)
  │     ├─ có → ui/src/QrCropper.tsx (kéo khung, thanh trượt) → cropToPngBase64 (canvas → PNG ≤1024px)
  │     └─ không → toPngBase64
  └─ POST /api/billing/recipient { bankBin, accountNo, accountName, staticQrBase64, qrMode, version }   BillingModule.cs:87
      └─ Billing/Application/PaymentQrService.cs  SaveAsync
          ├─ kiểm tra PNG (QrImages.IsPng ≤1MB, ≤2048px), qrMode ∈ {vietqr, static}
          ├─ static mà không có ảnh → 400
          └─ Domain/PaymentRecipient.cs → billing."PaymentRecipient" (ràng buộc CK_PaymentRecipient_QrMode)
```

## Luồng 6. Yêu cầu chuyển khoản (QR cho phụ huynh)
```
ui/src/PaymentQr.tsx  PaymentQr → POST /api/billing/classes/{id}/transfer-request   BillingModule.cs:56
  └─ PaymentQrService.CreateAsync (dòng 66) → số còn nợ của học sinh → ChooseAsync (dòng 108)
       ├─ qrMode = static & có ảnh  → trả ảnh tĩnh
       ├─ ngược lại → IVietQrGenerator = Infrastructure/LocalVietQrGenerator.cs
       │       VietQrPayload.Build(bankBin, accountNo, amount, content)  (EMVCo + CRC-16/CCITT) → ảnh PNG
       ├─ VietQR lỗi → ảnh tĩnh (nếu có)
       └─ không có gì → "manual" (chỉ thông tin chuyển khoản)
  UI: cứ 5 giây kiểm tra version công nợ / người nhận; đổi → xoá mã (không để QR cũ trên màn hình)
```

## Luồng 7. Chấm bài từ ảnh bằng AI
```
ui/src/SubmissionForm.tsx → POST .../submissions/{studentId}/photos      LearningModule.cs:112
  └─ LearningService.UploadPhotoAsync (dòng 112) → Infrastructure/S3LearningPhotoStore.cs (R2 private)
ui/src/EssayGrading.tsx → POST .../submissions/{studentId}/ai-grade      LearningModule.cs:131
  └─ Learning/Application/LearningService.cs:204 GradeWithAiAsync
      ├─ quota.ReserveAsync(owner, Grading, requestKey)   ServiceAccess/Application/AiQuotaLedger.cs:15
      ├─ đọc ảnh từ R2
      ├─ aiEngine.GradeAsync(rubric, photos)  dòng 241
      │     IAiGradingEngine = SimulationAiGradingEngine.cs | ClaudeAiGradingEngine.cs (chọn ở LearningModule.cs)
      ├─ thành công → quota.CommitAsync (dòng 244) → lưu đề xuất (chưa phải kết quả chính thức)
      └─ lỗi → quota.ReleaseAsync (dòng 257) → hoàn lượt
  Giáo viên sửa/xác nhận → PUT .../submissions/{studentId} (LearningModule.cs:106) → LearningService.RecordAsync (dòng 91)
```

## Luồng 8. Đề kiểm tra → học sinh làm bài không cần tài khoản
```
ui/src/Exams.tsx → POST /api/learning/classes/{id}/exams (BankEndpoints.cs:75) → ExamService.CreateAsync (dòng 58)
   → POST .../exams/{id}/open (BankEndpoints.cs:81): sinh token cho link làm bài
Học sinh mở link → ui/src/ExamTake.tsx
  └─ /api/exam-take/{token}  Learning/ExamTakeEndpoints.cs  (AllowAnonymous + rate limit 300/phút, LearningModule.cs:62-64)
      ├─ GET  /            → ExamTakeService.EntryAsync (dòng 25)
      ├─ POST /join        → JoinAsync (dòng 60): chọn tên, cấp cookie ekt.exam (HttpOnly, SameSite=Strict, Path=/api/exam-take)
      ├─ PUT  /attempt/answers/{order} → AnswerAsync (dòng 90): lưu từng câu
      └─ POST /attempt/submit → SubmitAsync (dòng 100)
Giáo viên chấm/xác nhận → BankEndpoints.cs:90-94 → kết quả theo kỹ năng (SkillResultService)
```
ADR: `docs/adr/0006-student-exam-access.md`.

## Luồng 9. Báo cáo tháng → PDF
```
ui/src/MonthlyReports.tsx
  ├─ PUT /draft  → Reporting/Application/DraftService.cs:40 (Version chống ghi đè)
  ├─ POST /ai-comment → DraftService.GenerateAiCommentAsync (dòng 56): quota Reserve/Commit/Release (dòng 62-102)
  │        → IAiCommentEngine (Simulation | ClaudeAiCommentEngine.cs)
  ├─ POST /previews → PreviewService.CreateAsync
  │        → ReportSourceCoordinator.CaptureAsync (dòng 11)
  │             ├─ IClassroomReportSource  (Classroom/Infrastructure/ClassroomReportSource.cs)
  │             ├─ ILearningReportSource   (Learning/Infrastructure/LearningReportSource.cs)
  │             └─ IBillingReportSource    (Billing/Infrastructure/BillingReportSource.cs)
  │        → lưu ReportPreview (Domain/ReportPreview.cs) kèm Stamp, hết hạn sau PreviewMinutes
  ├─ POST /exports {previewId, draftVersion, idempotencyKey}  ReportingModule.cs:50
  │     └─ ExportService.ExportAsync (dòng 12)
  │          ├─ [khoá] trùng key? preview còn hạn? stamp còn khớp? → ReportExport pending + lease
  │          ├─ BillingReportSource.PaymentAsync (dòng 35)  → VietQR | QR tĩnh | thủ công
  │          ├─ ReportHtmlTemplate.Render (dòng 91)        → HTML có font Noto
  │          ├─ ChromiumPdfRenderer.RenderAsync (dòng 13)  → PDF A4 (Playwright)
  │          ├─ S3ReportStore.PutAsync                      → Cloudflare R2
  │          └─ [khoá] kiểm tra lại → Complete(key, SHA-256) → ready
  └─ POST /exports/{id}/download-link → DownloadService.IssueAsync (dòng 11) → token có hạn (DownloadTokens.cs)
     GET  /exports/{id}/file?token=   → DownloadService.OpenAsync (dòng 22) → đọc R2 → application/pdf
```

## Luồng 10. Kích hoạt dịch vụ (giáo viên ↔ Admin)
```
ui/src/Service.tsx → POST /api/service/payment-requests  ServiceAccess/ServiceEndpoints.cs:15 → ServiceDesk.cs:32
ui/src/Admin.tsx, AdminTeacher.tsx (Admin đã đăng nhập + TOTP)
  └─ POST /api/admin/payment-requests/{id}/approve   AdminEndpoints.cs:24
      └─ ServiceAdministration.cs:109 ApproveAsync → tạo kỳ dịch vụ (Period) → service_access
Mọi request của giáo viên sau đó:
  endpoint filter → IAccountAccess = ServiceAccess/Application/AccessPolicy.cs:10
     blocked | unverified | pending | rejected → 403
     expired → chỉ đọc (CanRead), active → đọc + ghi (+ AI nếu bật)
```

## Luồng 11. Bayesian Knowledge Tracing → kế hoạch ôn tập
```
Kết quả kỹ năng đã xác nhận (SkillResultEndpoints.cs:19 → SkillResultService)
ui (tab Hồ sơ năng lực) → GET /api/learning/classes/{id}/competency → CompetencyService.ProfileAsync (dòng 27)
  └─ Learning/Domain/Mastery/KnowledgeTracing.cs
       Current(attempts, params): lặp Update (Bayes với nhị thức k/n) rồi Advance (+PLearn)
ui/src/ReviewPlans.tsx → POST .../review-plans/draft (ReviewPlanEndpoints.cs:32) → ReviewPlanService.DraftAsync (dòng 38)
  └─ Domain/Mastery/SkillPriority.cs (xếp kỹ năng cần ôn) → PlanDrafter.cs (dựng nháp theo buổi)
  → giáo viên sửa (PUT :51) → duyệt (POST :53, ApproveAsync dòng 157)
```
