# Kịch bản nghiệm thu theo 38 tiêu chí của BRD

Người thực hiện: Trần An Bình (phân tích yêu cầu, tài liệu, kịch bản kiểm thử). Ngày 31/12/2026, nhánh `master`, commit `3de3d2d`.

Tài liệu nối từng tiêu chí AC-01 đến AC-38 ở mục 7 của [BA_Requirements_Keeptrack.md](../BA_Requirements_Keeptrack.md) với cách kiểm tra tay và test tự động. Kết quả mong đợi đầy đủ nằm trong BRD.

**Cách lập:** đọc mã nguồn và nội dung test. Lần này **chưa chạy lại** bộ test. Lần chạy gần nhất nhóm ghi nhận ngày 08/12/2026 là 411/435 test API đạt; 24 test còn lại cần kho R2 hoặc bị quá thời gian.

## 1. Tổng hợp

| Trạng thái | Ý nghĩa | Số tiêu chí |
|---|---|---|
| Có test | Test tự động kiểm tra đúng tình huống chính | 27 |
| Một phần | Có chức năng, nhưng thiếu test hoặc thiếu một phần yêu cầu | 8 |
| Chưa đạt | Chưa có chức năng, hoặc cách làm khác BRD | 3 |

Ba tiêu chí chưa đạt là AC-16, AC-19 và AC-22. Tám tiêu chí một phần đều liên quan đến AI, trừ AC-30.

## 2. Phát hiện cần xử lý

| Mã | Mức độ | Phát hiện | Đề nghị |
|---|---|---|---|
| NT-01 | Cao | `AiGradingTests` và `AiCommentTests` chấp nhận cả 200 lẫn 403. Tài khoản test không được bật quyền AI nên luôn nhận 403, và test vẫn báo đạt. Luồng AI chấm bài và nhận xét chưa được kiểm tra qua API | Bật quyền AI và cấp lượt trong test, bắt buộc kết quả 200 |
| NT-02 | Trung bình | Đề online quy đổi về mức **gần nhất**: 90% thành 100%, 60% thành 50%. BRD ghi 90% thành 75%, 60% thành 75%, và 100% chỉ dùng khi làm đúng toàn bộ | Nhóm chốt quy tắc nào đúng cho đề online, rồi sửa mã hoặc BRD |
| NT-03 | Trung bình | Sửa hướng dẫn chấm có tăng số bản, nhưng bài đã chấm không lưu dùng bản nào nên không đánh dấu được bài chấm theo bản cũ | Làm tiếp issue #16 |
| NT-04 | Trung bình | Link ảnh bài làm có chữ ký và thời hạn 30 phút, nhưng khi mở không kiểm tra người đăng nhập. Ai có link còn hạn đều xem được | Kiểm tra phiên và chủ sở hữu, hoặc ghi rõ là rủi ro chấp nhận |
| NT-05 | Thấp | Nhận xét tháng không được đánh dấu "cần cập nhật" khi kết quả đổi; chỉ bản PDF đã xuất được đánh dấu | Thêm cảnh báo ở màn soạn báo cáo |
| NT-06 | Thấp | API chấm AI không kiểm tra cách chấm của bài; chỉ giao diện ẩn nút khi bài đang để tự chấm | Kiểm tra thêm ở API |

NT-02 đến NT-06 phát hiện khi đọc mã, chưa chạy tái hiện.

## 3. Bảng nghiệm thu

Tên trong cột "Test tự động" là tệp trong `tests/ApiTests` (đuôi `Tests`) hoặc `ui/e2e` (đuôi `.spec`).

### Lớp, điểm danh, học phí

| Mã | Cách kiểm tra tay | Test tự động | Trạng thái |
|---|---|---|---|
| AC-01 | Tạo lớp học T2-T4-T6 kèm đơn giá, dán danh sách học sinh, tải lại trang | `class-flow.spec`, `ClassroomTests`, `RosterTests` | Có test |
| AC-02 | Điểm danh một em có mặt, một em vắng rồi lưu | `attendance.spec` | Có test |
| AC-05 | Đơn giá 150.000 đồng, 8 buổi có mặt, thêm một buổi vắng và một buổi hủy | `TuitionTests.Eight_present_sessions_at_150000_are_persisted_as_1200000` | Có test |
| AC-06 | Đổi đơn giá từ ngày 16, xem học phí từng buổi | `TuitionTests.Effective_prices_exclusions_makeups_and_attendance_corrections_keep_old_session_price` | Có test |

### Thu tiền, công nợ, mã QR

| Mã | Cách kiểm tra tay | Test tự động | Trạng thái |
|---|---|---|---|
| AC-07 | Mở thông tin chuyển khoản của em còn nợ 700.000 đồng, quét thử mã | `PaymentQrTests.Vietqr_uses_total_debt_including_old_period_and_never_records_payment` | Có test |
| AC-08 | Tạo mã QR, không ghi nhận tiền, tải lại trang | Như AC-07 | Có test |
| AC-25 | Nợ cũ 500.000, phí mới 900.000, ghi nhận 700.000 đồng | `PaymentTests.Receipt_pays_oldest_debt_first_and_survives_reload_without_copying_fees` | Có test |
| AC-26 | Ngày 05/11 ghi nhận 500.000 đồng trả nợ tháng 10, xem Thống kê hai tháng | `CashflowStatisticsTests.Cashflow_counts_actual_november_receipt_once_even_when_it_pays_october_debt` | Có test |
| AC-27 | Hủy một phiếu thu: thử để trống lý do, sau đó nhập lý do | `ReceiptCorrectionTests`, `receipt-corrections.spec` | Có test |
| AC-28 | Ngắt dịch vụ tạo QR, thử khi có và khi không có ảnh QR tĩnh | `PaymentQrTests.Qr_failure_falls_back_to_private_static_then_complete_manual_details`, `ReportDownloadTests` | Có test |

### Bảo lưu

| Mã | Cách kiểm tra tay | Test tự động | Trạng thái |
|---|---|---|---|
| AC-10 | Thu 1.200.000, dùng 750.000 đồng, duyệt bảo lưu rồi trừ vào tháng sau hai lần liên tiếp | `ReserveTests.Approval_moves_only_unused_money_...`, `ReserveUseTests.The_same_command_is_applied_once_...` | Có test |
| AC-11 | Em vắng có phép, chưa đóng tiền, thử tạo bảo lưu | `ReserveTests.Nothing_can_be_reserved_without_money_paid_...` | Có test |
| AC-12 | Bảo lưu lớn hơn học phí tháng sau | `ReserveUseTests.A_reserve_larger_than_the_fee_clears_the_debt_and_the_rest_stays_separate` | Có test |

### Đánh giá và AI

| Mã | Cách kiểm tra tay | Test tự động | Trạng thái |
|---|---|---|---|
| AC-03 | Tự chấm hai chỉ số khác mức nhau, xác nhận, sửa lại | `assessment.spec`, `AssessmentTests` | Có test |
| AC-04 | Tải ảnh, nhập hướng dẫn, bấm AI chấm, sửa rồi xác nhận | `AiGradingTests` chỉ tới bước bị từ chối (NT-01) | Một phần |
| AC-09 | Bấm AI soạn nhận xét, sửa, thêm emoji, xuất PDF | `AiCommentTests` (NT-01), `report-edit.spec` | Một phần |
| AC-14 | Tải ảnh mờ rồi bấm AI chấm | AI trả cảnh báo và độ tin cậy, nhưng vẫn đề xuất mức; chưa có test | Một phần |
| AC-15 | Chấm lại cùng bài, xem hồ sơ có bị thêm đầu điểm không | `AssessmentTests.Draft_does_not_replace_confirmed_result_...`; chưa có trạng thái "Cần kiểm tra" | Một phần |
| AC-16 | Không kiểm tra được | Chưa có chức năng cảnh báo sớm (issue #19) | Chưa đạt |
| AC-17 | Mở biểu đồ của em mới có một bài | `ProgressTests`, `CompetencyRuleTests.A_single_attempt_or_none_is_insufficient_data_and_never_weak` | Có test |
| AC-18 | Lần lượt chọn bốn trạng thái: không làm, không có câu đúng, không giao, chưa đánh giá | `AssessmentTests.Explicit_states_preserve_zero_and_missing_distinction`, `ProgressTests` | Có test |
| AC-19 | Chấm bài có tỷ lệ 0, 25, 50, 60, 75, 90, 100% | Hướng dẫn gửi AI chưa nêu quy tắc quy đổi và mức 0; đề online dùng quy tắc khác (NT-02) | Chưa đạt |
| AC-20 | Đặt mặc định tự chấm, đổi một em sang AI | `AssessmentTests.Method_can_be_ai_or_manual_until_a_result_is_processed`; xem NT-06 | Một phần |
| AC-21 | Bấm AI chấm, chuyển sang tự chấm trước khi AI trả lời | Số phiên bản chặn kết quả về muộn; chưa có test hai việc xảy ra cùng lúc | Một phần |
| AC-22 | Chấm xong rồi sửa hướng dẫn chấm | Chưa có chức năng đánh dấu bài chấm theo bản cũ (NT-03) | Chưa đạt |
| AC-23 | Tạo nhận xét, sau đó sửa kết quả đánh giá | `ExportFreshnessTests` chỉ kiểm tra bản PDF (NT-05) | Một phần |
| AC-24 | Tắt AI, tự viết nhận xét, xuất PDF | `monthly-reports.spec`, `report-edit.spec` | Có test |

### Báo cáo và bảo mật dữ liệu

| Mã | Cách kiểm tra tay | Test tự động | Trạng thái |
|---|---|---|---|
| AC-13 | Xuất báo cáo của một em, tìm tên em khác trong PDF | `monthly-reports.spec`, `ReportExportTests` (cần kho R2) | Có test |
| AC-29 | Sửa nhận xét ở bản xem trước, điều chỉnh phí, xuất lại | `ReportPreviewTests`, `FeeAdjustmentTests`, `export-freshness.spec` | Có test |
| AC-30 | Dùng tài khoản B mở link lớp, báo cáo và ảnh của tài khoản A | `RosterTests`, `ReportDownloadTests.Download_requires_current_owner_session_and_unexpired_bound_token`; ảnh bài làm chưa đạt (NT-04) | Một phần |

### Tài khoản, dịch vụ và quyền AI

| Mã | Cách kiểm tra tay | Test tự động | Trạng thái |
|---|---|---|---|
| AC-31 | Đăng ký, xác minh email, thử mở lớp trước khi được duyệt | `RegistrationTests` | Có test |
| AC-32 | Gia hạn khi còn hạn và khi đã hết hạn | `ServicePeriodTests.Renewal_continues_at_the_end_and_expiry_is_read_only` | Có test |
| AC-33 | Để hết hạn rồi thử sửa; khóa tài khoản đang đăng nhập | `ServicePeriodTests.Lock_revokes_sessions_and_unlock_does_not_extend` | Có test |
| AC-34 | Tắt rồi bật lại quyền AI, so số lượt trước và sau | `AiQuotaTests.Ai_needs_the_flag_and_an_explicit_quota_but_manual_work_continues` | Có test |
| AC-35 | Bấm AI liên tiếp nhiều lần khi còn ít lượt | `AiQuotaTests.Concurrent_duplicate_failed_and_restarted_requests_keep_the_ledger_exact` | Có test |
| AC-36 | Khóa tài khoản khi AI đang chạy | `AiQuotaTests.Turns_stay_with_their_period_and_lock_voids_late_results` | Có test |
| AC-37 | Để yên quá 2 giờ; đặt lại mật khẩu rồi dùng lại phiên cũ | `SessionTests`, `AccountRecoveryTests` | Có test |
| AC-38 | Admin đăng nhập thiếu mã TOTP, sau đó thử mở lớp học | `AdminLoginTests`, `AdminSessionTests` | Có test |

## 4. Cách chạy

```powershell
# Test API: cần PostgreSQL 18 và tài khoản có quyền CREATEDB
$env:TEST_DATABASE_CONNECTION = '<chuỗi kết nối tới máy chủ PostgreSQL dùng để kiểm thử>'
dotnet test tests/ApiTests -c Release

# Test giao diện: chạy hệ thống trước, xem README
cd ui
npx playwright test
```

## 5. Biên bản kiểm tra tay

Điền khi chạy thật, mỗi dòng một tiêu chí. Không ghi "Đạt" nếu chưa chạy.

| Ngày | Người chạy | Mã | Môi trường | Kết quả thực tế | Đạt / Không đạt | Ảnh hoặc issue |
|---|---|---|---|---|---|---|
| | | | | | | |
