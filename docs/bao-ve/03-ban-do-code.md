# 03 – Bản đồ code: "chức năng X nằm ở đâu?"

Quy ước: UI = `ui/src/`, BE = `src/Modules/`. Số sau dấu `:` là dòng.

## Hạ tầng chung
| Thầy hỏi | Trả lời |
|---|---|
| Điểm khởi động backend | `src/Host/Program.cs` |
| Đăng ký module, DI | `Program.cs:29-40` |
| Middleware bảo mật, CSRF, no-store | `Program.cs:115-131` |
| Gắn các nhóm API | `Program.cs:132-141` (`MapAuth`, `MapClassroom`…) |
| Kiểm tra migration lúc khởi động | `Program.cs:58-90` |
| Hợp đồng giữa các module | `src/Contracts/*.cs` |
| Hàm gọi API phía UI | `ui/src/api.ts` (`api<T>()`, CSRF) |
| Điều hướng UI | `ui/src/router.ts`, `ui/src/App.tsx` |
| Popup/drawer dùng chung | `ui/src/ui/popup.tsx` |
| Xử lý 401/403 trên UI | `ui/src/access.ts` |
| Docker / deploy | `compose.yaml`, `compose.https.yaml`, `docs/deploy/VPS.md` |
| Quyết định kiến trúc | `docs/adr/0001…0008` |

## Identity – tài khoản
| Chức năng | UI | API (file:dòng) | Xử lý |
|---|---|---|---|
| Đăng ký | `Register.tsx` | `POST /api/auth/register` – `Identity/Endpoints/AccountEndpoints.cs:18` | UserManager, `EmailTokens` |
| Xác minh email | `TokenAction.tsx` | `POST /api/auth/verify-email` – `AccountEndpoints.cs:49` | |
| Quên / đặt lại mật khẩu | `App.tsx` (ForgotPassword) | `AccountEndpoints.cs:68, :82` | |
| Đổi email | `AccountSettings.tsx` | `AccountEndpoints.cs:98, :122` | |
| Đăng nhập (+ TOTP Admin) | `Login.tsx` | `POST /api/auth/login` – `AuthEndpoints.cs:26` | `Infrastructure/SessionService.cs:10` |
| Kiểm tra phiên | | | `SessionService.cs:31` |
| Thông tin tôi | | `GET /api/auth/me` – `AuthEndpoints.cs:62` | |
| Đăng xuất | | `AuthEndpoints.cs:73` | |
| Cấu hình mật khẩu, cookie | | | `IdentityModule.cs:16-42` |
| Tạo Admin đầu tiên | | lệnh `--setup-admin` | `Infrastructure/AdminSetup.cs` |

## ServiceAccess – dịch vụ & Admin
| Chức năng | UI | API | Xử lý |
|---|---|---|---|
| Trạng thái dịch vụ của tôi | `Service.tsx` | `GET /api/service` – `ServiceEndpoints.cs:14` | `ServiceDesk.cs:11` |
| Gửi yêu cầu kích hoạt | `Service.tsx` | `POST /api/service/payment-requests` – `:15` | `ServiceDesk.cs:32` |
| Tính quyền đọc/ghi/AI | | | `AccessPolicy.cs:10` |
| Admin: danh sách giáo viên | `Admin.tsx` | `AdminEndpoints.cs:14` | `ServiceAdministration.cs:16` |
| Admin: duyệt / từ chối | `AdminTeacher.tsx` | `AdminEndpoints.cs:24, :26` | `ServiceAdministration.cs:109, :146` |
| Admin: kỳ dịch vụ, hạn mức AI | `AdminPeriods.tsx`, `AdminAi.tsx` | `AdminEndpoints.cs:28-34` | `PeriodAdministration.cs` |
| Admin: khoá tài khoản | `AdminTeacher.tsx` | `AdminEndpoints.cs:36, :38` | `AccountLocks.cs` |
| Hạn mức AI (giữ chỗ / trừ / hoàn) | `QuotaTable.tsx` | | `AiQuotaLedger.cs:15, :46, :62` |

## Classroom – lớp, học sinh, lịch, điểm danh
| Chức năng | UI | API | Xử lý |
|---|---|---|---|
| Danh sách / tạo / sửa lớp | `CreateClass.tsx` | `ClassroomModule.cs:42-57` | `ClassroomService.cs:15` |
| Học sinh | `StudentList.tsx`, `StudentForm.tsx`, `StudentDetail.tsx` | `RosterEndpoints.cs:24-38` | `RosterService.cs:33-46` |
| Dán danh sách học sinh | `PasteStudents.tsx`, `student-paste.ts` | (gọi API học sinh, ghi danh) | |
| Ghi danh vào lớp | `Roster.tsx`, `EnrollmentForm.tsx` | `RosterEndpoints.cs:40-47` | `RosterService.cs:67, :82` |
| Lịch tuần | `ScheduleEditor.tsx`, `ScheduleForm.tsx` | `SessionEndpoints.cs:23-24` | `SessionService.cs:91, :96` |
| Sinh buổi học | `Sessions.tsx` | `SessionEndpoints.cs:26` | `SessionService.cs:118` |
| Đổi trạng thái buổi (đã dạy, huỷ) | `SessionStatusForm.tsx` | `SessionEndpoints.cs:32` | `SessionService.cs:80` |
| Điểm danh | `AttendanceBoard.tsx` | `SessionEndpoints.cs:34-35` | `SessionService.cs:155, :187` |
| Buổi chưa điểm danh | | `SessionEndpoints.cs:36` | `SessionService.cs:274` |
| Lịch sử thay đổi buổi | | `SessionEndpoints.cs:37` | `SessionService.cs:286` |
| Hôm nay / lịch tuần | `Today.tsx`, `WeekCalendar.tsx` | `SessionEndpoints.cs:44-45` | `SessionService.cs:216, :233` |
| Gửi sự kiện sang Billing | | | `Infrastructure/ClassroomChangeDispatcher.cs` |

## Billing – học phí
| Chức năng | UI | API (`BillingModule.cs`) | Xử lý |
|---|---|---|---|
| Đơn giá theo ngày hiệu lực | `RateForm.tsx` | `:37-38` | `BillingService.cs:43, :48` |
| Tính tiền từ điểm danh | | (sự kiện) | `BillingService.cs:76` `ApplyEventAsync`, `Domain/SessionCharge.cs:19` |
| Bảng học phí tháng | `Tuition.tsx`, `MonthPreview.tsx` | `:48` | `BillingService.cs:130` |
| Ghi nhận đã thu | `ReceiptForm.tsx`, `BulkReceipt.tsx` | `:107` | `PaymentService.cs:41` |
| Sửa phiếu thu | `ReceiptCorrection.tsx` | `:54` | `ReceiptCorrections.cs` |
| Điều chỉnh (giảm, phụ thu) | `AdjustmentForm.tsx` | `:43` | `AdjustmentService.cs` |
| Bảo lưu học phí | `Reserve.tsx`, `ReserveLedger.tsx` | `:90-105` | `ReserveService.cs` |
| Công nợ mọi lớp | `Billing.tsx` | `/api/billing/debts` `:66` | `DebtService.cs:14` |
| Dòng tiền / thống kê | `CashflowStatistics.tsx`, `StatsCharts.tsx` | `:50, :52` | `StatisticsService.cs:18, :34` |
| Tài khoản nhận tiền, chế độ QR | `PaymentQr.tsx` (`RecipientSettings`), `BankPicker.tsx` | `:86-87` | `PaymentQrService.cs` |
| Cắt ảnh QR | `QrCropper.tsx`, `png-image.ts` | | |
| QR mẫu | `SampleQr.tsx` | `:89` | `PaymentQrService.SampleAsync` |
| Yêu cầu chuyển khoản | `PaymentQr.tsx` | `:56` | `PaymentQrService.CreateAsync` → `ChooseAsync` |
| Sinh VietQR (EMVCo, CRC-16) | | | `Infrastructure/LocalVietQrGenerator.cs` |
| Worker cập nhật học phí | | | `Infrastructure/BillingWorker.cs` |

## Learning – học tập
| Chức năng | UI | API | Xử lý |
|---|---|---|---|
| Đánh giá, rubric | `Learning.tsx` | `LearningModule.cs:88-97` | `LearningService.cs:39, :80` |
| Nhập kết quả | `SubmissionForm.tsx` | `LearningModule.cs:106` | `LearningService.cs:91` |
| Ảnh bài làm | `SubmissionForm.tsx` | `LearningModule.cs:112-128` | `LearningService.cs:112-187`, `S3LearningPhotoStore.cs` |
| Chấm bằng AI | `EssayGrading.tsx` | `LearningModule.cs:131` | `LearningService.cs:204`, `ClaudeAiGradingEngine.cs` / `SimulationAiGradingEngine.cs` |
| Tiến bộ học sinh | `Progress.tsx` | `LearningModule.cs:100` | `LearningService.cs:58` |
| Chương trình lớp, kỹ năng | `Lessons.tsx` | `CurriculumEndpoints.cs` | `CurriculumService.cs` |
| Ngân hàng câu hỏi, nhập Excel | `QuestionBank.tsx`, `RichStemEditor.tsx` | `BankEndpoints.cs:28, :43-49` | `QuestionBankService.cs`, `ImportService.cs` |
| Đề kiểm tra | `Exams.tsx` | `BankEndpoints.cs:59-94` | `ExamService.cs` |
| Học sinh làm bài (không tài khoản) | `ExamTake.tsx` | `/api/exam-take/{token}` – `ExamTakeEndpoints.cs` | `ExamTakeService.cs` |
| Kết quả theo kỹ năng | `SkillResults.tsx` | `SkillResultEndpoints.cs` | `SkillResultService.cs` |
| Hồ sơ năng lực (BKT) | (tab Hồ sơ năng lực) | `CompetencyEndpoints.cs` | `CompetencyService.cs`, `Domain/Mastery/KnowledgeTracing.cs` |
| Học liệu | `Personalization.tsx` | `MaterialEndpoints.cs` | `MaterialService.cs` |
| Kế hoạch ôn tập | `ReviewPlans.tsx` | `ReviewPlanEndpoints.cs:32-53` | `ReviewPlanService.cs`, `SkillPriority.cs`, `PlanDrafter.cs` |

## Reporting – báo cáo tháng
| Chức năng | UI | API (`ReportingModule.cs`) | Xử lý |
|---|---|---|---|
| Bản nháp nhận xét | `ReportDraftForm.tsx`, `MonthlyReports.tsx` | `:74-75` | `DraftService.cs:40` |
| Gợi ý nhận xét AI | `ReportDraftForm.tsx` | `:76` | `DraftService.GenerateAiCommentAsync`, `ClaudeAiCommentEngine.cs` |
| Xem trước | `ReportPreview.tsx` | `:73`, `:64` | `PreviewService.cs`, `ReportSourceCoordinator.cs` |
| Xuất PDF | `MonthlyReports.tsx:74` | `:50` | `ExportService.cs:12` |
| Dựng HTML / PDF | | | `ReportHtmlTemplate.cs:91`, `ChromiumPdfRenderer.cs:13` |
| Lưu R2 | | | `S3ReportStore.cs` |
| Tải PDF | `ReportExports.tsx` | `:51`, `:56` | `DownloadService.cs:11, :22`, `DownloadTokens.cs` |
| PDF nào đã lỗi thời | `ReportExports.tsx` | `:62` | `ExportFreshness.cs` |
| Màn báo cáo tổng | `ReportsScreen.tsx`, `MonthReport.tsx` | | |

## Kiểm thử
| Loại | Ở đâu |
|---|---|
| Test API (xUnit, PostgreSQL thật) | `tests/ApiTests/*Tests.cs`; khung chạy `tests/ApiTests/TestApplication.cs` |
| E2E (Playwright, desktop + mobile) | `ui/e2e/*.spec.ts`, cấu hình `ui/playwright.config.ts` |
