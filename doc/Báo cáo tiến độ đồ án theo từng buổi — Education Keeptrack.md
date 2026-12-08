# Báo cáo tiến độ đồ án theo từng buổi — Education Keeptrack

Dec 8, 2026 · @Trương Toản

Qua 7 buổi báo cáo từ 22/10 đến 08/12/2026, nhóm đi từ phân tích yêu cầu đến hệ thống chạy thật trên VPS với 6 module, 155 commit và pull request cuối là #121.

## Thông tin chung

| Mục | Nội dung |
| --- | --- |
| Học phần | Đồ án phát triển ứng dụng phía máy chủ nâng cao (608819) |
| Đề tài | Education Keeptrack — hệ thống quản lý lớp học, theo dõi học tập và học phí, định hướng tích hợp AI hỗ trợ giáo viên |
| Giảng viên hướng dẫn | ThS. Lê Văn Minh |
| Trường, khoa | Trường Đại học Xây dựng Hà Nội, Khoa Công nghệ thông tin |
| Mã nguồn | [github.com/truongtoanr0602/EducationKeeptrack](https://github.com/truongtoanr0602/EducationKeeptrack) |
| Thời gian | 16/10/2026 – 08/12/2026 |

| Thành viên | Phụ trách chính |
| --- | --- |
| Trương Quốc Toản (trưởng nhóm) | Kiến trúc Modular Monolith, module Billing, triển khai Docker Compose và VPS, điều phối nhóm |
| Đào Đăng Quang | Giao diện React (ưu tiên điện thoại), module Learning (ngân hàng câu hỏi, đề kiểm tra online), kiểm thử Playwright |
| Nguyễn Bá Nam | Module Classroom (lớp, học sinh, lịch, điểm danh), module Reporting (báo cáo tháng, PDF) |
| Trần An Bình | Phân tích yêu cầu, thiết kế CSDL, tài liệu và báo cáo, kịch bản kiểm thử |

Mỗi buổi được trình bày theo 5 mục: mục tiêu, công việc đã làm, kết quả và minh chứng, góp ý của giảng viên, kế hoạch buổi sau. Buổi 1 và 2 lấy theo báo cáo đã nộp; từ buổi 3, mốc buổi được tính theo tuần (thứ Năm) và nội dung lấy từ lịch sử commit, pull request trên GitHub.

## Bảng tổng hợp tiến độ

| Buổi | Ngày | Giai đoạn làm việc | Nội dung chính | Kết quả |
| --- | --- | --- | --- | --- |
| 1 | 22/10/2026 | 16/10 – 22/10 | Phân tích yêu cầu, thiết kế kiến trúc và CSDL, khung lõi Classroom – Billing – Reporting | Báo cáo buổi 1; đăng nhập, lớp, học sinh, điểm danh, học phí, thu tiền, xuất PDF lên R2 chạy được |
| 2 | 29/10/2026 | 23/10 – 29/10 | Tiếp thu 5 góp ý buổi 1, giải thích chi tiết từng module | Báo cáo buổi 2; bảng NFR-01…16; tài liệu giao tiếp liên module |
| 3 | 05/11/2026 | 30/10 – 05/11 | Kịch bản chức năng AI gợi ý ôn tập; giáo án mẫu | Báo cáo kịch bản AI (UC-AI-01…06), phạm vi Toán lớp 2 |
| 4 | 12/11/2026 | 06/11 – 12/11 | Chốt kịch bản AI v1; Identity, ServiceAccess; Learning (chương trình, kỹ năng, kế hoạch ôn tập) | ADR-0003; đăng ký – duyệt dịch vụ – Admin TOTP; hồ sơ năng lực |
| 5 | 19/11/2026 | 13/11 – 19/11 | Triển khai VPS + HTTPS + SMTP; giao diện ưu tiên điện thoại; AI chấm ảnh bài làm, nhận xét tháng | Hệ thống chạy trên VPS; 4 tab Hôm nay, Hóa đơn, Báo cáo, Học sinh |
| 6 | 26/11/2026 | 20/11 – 26/11 | BKT + đề xuất kế hoạch ôn tập; ngân hàng câu hỏi, đề kiểm tra online; popup, VietQR | Mô hình BKT và đánh giá offline; 4 dạng câu hỏi, chấm tự luận |
| 7 | 08/12/2026 | 27/11 – 08/12 | Hoàn thiện UI, chọn QR VietQR/QR tĩnh, sửa lỗi lưu PDF trên production, chuẩn bị bảo vệ | PR #121 đã merge và deploy; báo cáo bảo vệ, kịch bản demo |

## Buổi 1 — Phân tích yêu cầu và thiết kế hệ thống (22/10/2026)

**Mục tiêu:** chốt bài toán, yêu cầu chức năng và phi chức năng, kiến trúc tổng thể, thiết kế CSDL; dựng được khung lõi chạy thật.

**Công việc đã làm**

- Phân tích bài toán giáo viên dạy thêm: quản lý lớp, điểm danh, học phí theo buổi thực học, kết quả học tập, báo cáo tháng cho phụ huynh.
- Viết BA Requirements, Technical Spec, Ticket Breakdown (T01…), thiết kế giao diện.
- Chọn kiến trúc Modular Monolith trên .NET 10, mỗi module một schema PostgreSQL; vẽ ERD cho 6 schema `identity`, `service_access`, `classroom`, `billing`, `learning`, `reporting`.
- Lập trình khung lõi:
  - Đăng nhập giáo viên, lớp thuộc sở hữu giáo viên (T01, PR #2).
  - Danh sách học sinh, lịch tuần, buổi học và điểm danh có phiên bản (PR #3, #4).
  - Tính học phí từ điểm danh qua Outbox (PR #5); thu tiền từng phần, chuyển nợ (PR #7); điều chỉnh học phí có kiểm toán (PR #9); sửa/hủy phiếu thu; thống kê dòng tiền.
  - Đánh giá thủ công có lịch sử kết quả (PR #6); yêu cầu thanh toán QR (PR #8).
  - Báo cáo tháng: bản nháp, xem trước, dựng PDF, lưu kho riêng tư Cloudflare R2, link tải có hạn (PR #28).

**Kết quả và minh chứng:** `doc/bao-cao-thong-do-an-buoi-1.md` (phân tích yêu cầu, phân rã chức năng, kiến trúc, ERD, phạm vi AI); 27 commit trong giai đoạn.

**Góp ý của giảng viên:** nhận ở buổi 2 (xem mục buổi 2).

**Kế hoạch buổi sau:** chi tiết hóa yêu cầu phi chức năng, giải thích từng module và cách các module giao tiếp.

## Buổi 2 — Tiếp thu góp ý và giải thích kiến trúc module (29/10/2026)

**Mục tiêu:** sửa báo cáo buổi 1 theo 5 góp ý; trình bày cấu trúc bên trong từng module.

**Góp ý của giảng viên và cách xử lý**

| # | Góp ý | Cách nhóm xử lý |
| --- | --- | --- |
| 1 | AI chấm bài phải giới hạn môn học và đo được độ tin cậy | Chốt môn và dạng bài hỗ trợ; bộ chỉ số Accuracy, Precision, Recall, tỷ lệ giáo viên sửa đề xuất; quy trình thực nghiệm ≥ 50 bài |
| 2 | Yêu cầu phi chức năng viết quá chung | Bảng NFR-01…NFR-16, mỗi yêu cầu có chỉ tiêu đo và cách kiểm tra |
| 3 | Nghiệp vụ giáo viên đổi buổi học | Phân tích 5 tình huống (dời buổi, hủy buổi, đổi lịch tuần, nghỉ theo khoảng ngày, buổi tăng cường) và thiết kế UI cài đặt buổi học |
| 4 | Thiếu hướng dẫn nhập liệu cho giáo viên | Sơ đồ quy trình vận hành từ A–Z và mô tả từng bước |
| 5 | Tính khả thi của các tính năng AI | Ma trận khả thi và rủi ro; chọn phần cam kết trong đồ án; ước tính chi phí API |

**Công việc đã làm:** giải thích 6 module (trách nhiệm, thực thể, service, endpoint, luồng gọi từ Domain lên Endpoint); tài liệu giao tiếp liên module qua `Contracts` và Outbox.

**Kết quả và minh chứng:** `docs/Bao_Cao_Buoi_2.md`, `docs/Bao_cao_buoi_2_EducationKeeptrack.md`, `docs/bao-cao-buoi-2-feedback.md`.

**Kế hoạch buổi sau:** viết kịch bản chi tiết cho chức năng AI, giới hạn phạm vi thí điểm.

## Buổi 3 — Kịch bản chức năng AI (05/11/2026)

**Mục tiêu:** từ góp ý số 1 và 5, chốt một chức năng AI khả thi, có phạm vi hẹp và đo được.

**Công việc đã làm**

- Chọn chức năng: gợi ý ôn tập cá nhân và kế hoạch buổi học dựa trên kết quả học tập.
- Giới hạn thí điểm: Toán lớp 2, từ đầu năm đến hết học kỳ 1, ưu tiên lớp 1–2 học sinh; bộ sách cấu hình theo từng lớp.
- Đặc tả 6 kịch bản:
  1. UC-AI-01 Thiết lập chương trình cho lớp.
  2. UC-AI-02 Ghi nhận kết quả theo kỹ năng.
  3. UC-AI-03 Xem hồ sơ năng lực.
  4. UC-AI-04 Tạo đề xuất ôn tập tuần.
  5. UC-AI-05 Chỉnh sửa, duyệt kế hoạch.
  6. UC-AI-06 Ôn tập, đánh giá lại và điều chỉnh.
- Nguyên tắc kiểm soát: AI chỉ soạn dự thảo, giáo viên duyệt mới áp dụng; ví dụ minh họa lớp 2 học sinh.
- Soạn giáo án mẫu làm dữ liệu đầu vào.

**Kết quả và minh chứng:** `docs/Bao_cao_kich_ban_AI_EducationKeeptrack.md` (02/11), `docs/Giai_thich_giao_tiep_lien_module.md`, giáo án mẫu (03/11).

**Góp ý của giảng viên:** *cần bổ sung.*

**Kế hoạch buổi sau:** thống nhất kịch bản AI thành bản v1 để lập trình; làm phần đăng ký dịch vụ và quản trị.

## Buổi 4 — Thống nhất AI v1, Identity, ServiceAccess và Learning (12/11/2026)

**Mục tiêu:** đóng phạm vi AI v1; hoàn thành luồng tài khoản – kích hoạt dịch vụ; dựng nền dữ liệu học tập theo kỹ năng.

**Công việc đã làm**

- Tài liệu: `Kich_ban_AI_thong_nhat.md`, ADR-0003 (truy cập dịch vụ và AI), cập nhật glossary.
- Identity: Admin đăng nhập 2 bước TOTP, danh sách hồ sơ giáo viên (PR #23); đặt lại mật khẩu, đổi email có xác minh và thu hồi phiên (PR #25).
- ServiceAccess: giáo viên đăng ký, đối soát thanh toán, kỳ dịch vụ đầu tiên (PR #24); gia hạn, sửa kỳ, khóa tài khoản (PR #26); cờ AI và hạn mức lượt AI theo kỳ (PR #27, #36).
- Host từ chối khởi động khi còn migration chưa chạy.
- Learning (T27–T31): chương trình lớp và quy tắc đạt (PR #31), học liệu theo kỹ năng (PR #32), kết quả theo kỹ năng (PR #33), hồ sơ năng lực (PR #34), kế hoạch ôn tập tuần có phiên bản và duyệt (PR #35).
- Giao diện: khung ứng dụng mới, làm lại màn hình tài khoản và Admin.

**Kết quả và minh chứng:** 26 commit ngày 11/11; nhánh `feat/learning-curriculum-plan` merge ngày 12/11.

**Góp ý của giảng viên:** *cần bổ sung.*

**Kế hoạch buổi sau:** đưa hệ thống lên VPS, làm giao diện ưu tiên điện thoại, nối AI vào chấm bài và nhận xét tháng.

## Buổi 5 — Triển khai VPS, giao diện điện thoại và AI chấm bài (19/11/2026)

**Mục tiêu:** hệ thống chạy trên Internet; giáo viên dùng được trên điện thoại; AI hỗ trợ chấm bài và viết nhận xét.

**Công việc đã làm**

- Triển khai: Docker Compose trên VPS, HTTPS, gửi email qua SMTP, sao lưu, runbook; công cụ di chuyển PDF sang R2 có kiểm tra và rollback (PR #30).
- Nghiệp vụ: nguồn tiền trả trước, bảo lưu khi ốm và trừ vào kỳ sau (PR #20, #21); đánh dấu PDF đã cũ và chỉ ra thay đổi (PR #22); biểu đồ tiến bộ 2 chỉ số (PR #18).
- Giao diện ưu tiên điện thoại (ADR-0005): 4 tab Hôm nay, Hóa đơn, Báo cáo, Học sinh (PR #43–#48); tăng tốc bằng cache, tải trễ route (PR #49).
- Trải nghiệm lần đầu: luồng thiết lập ban đầu, tạo lớp một lần có lịch và học phí, dán danh sách học sinh, chọn ngân hàng và QR mẫu, theo dõi trạng thái duyệt (PR #53–#59).
- AI: lưu ảnh bài làm (#13), chấm bài có giữ lượt và phương án dự phòng (#14), soạn nhận xét tháng và lộ trình (#16, #41).
- PDF thân thiện phụ huynh: trang tổng quan và trang chi tiết.

**Kết quả và minh chứng:** `docs/deploy/VPS.md`, `docs/verification/T12-T13-T16-ai-features.md`; 39 commit trong giai đoạn.

**Góp ý của giảng viên:** *cần bổ sung.*

**Kế hoạch buổi sau:** đưa mô hình cá nhân hóa (BKT) vào kế hoạch ôn tập; làm ngân hàng câu hỏi và đề kiểm tra online.

## Buổi 6 — Cá nhân hóa BKT, đề kiểm tra online và hoàn thiện UI (26/11/2026)

**Mục tiêu:** đề xuất ôn tập có căn cứ đo được; học sinh làm bài online; giao diện đạt chuẩn dùng trên điện thoại.

**Công việc đã làm**

- Cá nhân hóa: Bayesian Knowledge Tracing ước lượng mức nắm kỹ năng; AI soạn dự thảo kế hoạch ôn tập kèm lý do chọn từng kỹ năng; công cụ đánh giá offline mô hình (PR #76).
- Học tập: bài học theo chương trình, nhập Excel, ngân hàng câu hỏi, đề kiểm tra online và trang làm bài cho học sinh (PR #102).
- Dạng câu hỏi (ADR-0008): trắc nghiệm, điền khuyết, tự luận, có điểm, đề có định dạng và âm thanh; giáo viên chấm tự luận theo câu hoặc theo học sinh (PR #112–#116).
- Giao diện: form chuyển vào popup (Radix, vaul), icon và thông báo toast; vẽ VietQR tại chỗ kèm khung thông tin chuyển khoản; sửa lỗi axe, vùng chạm 44px; ngày dạng dd/mm/yyyy.
- Lịch tuần/tháng trên Hôm nay, tạo buổi hàng loạt có xem trước (PR #103–#108); nhận ảnh QR tĩnh JPG, WebP (PR #110).

**Kết quả và minh chứng:** `docs/ml/co-che-ca-nhan-hoa-ai.md`, `docs/ml/danh-gia-mo-hinh.md`; 42 commit trong giai đoạn.

**Góp ý của giảng viên:** *cần bổ sung.*

**Kế hoạch buổi sau:** rà soát toàn bộ giao diện, merge các nhánh còn mở, viết báo cáo và chuẩn bị demo bảo vệ.

## Buổi 7 — Hoàn thiện và chuẩn bị bảo vệ (08/12/2026)

**Mục tiêu:** đóng bản phát hành cuối trên VPS; hoàn thiện tài liệu bảo vệ.

**Công việc đã làm**

- Merge các nhánh UI còn mở (PR #96–#102, #118–#120): form còn lại vào popup, thanh giữ chỗ khi tải, màn hình lỗi có nút tải lại, cảnh báo khi đóng tab còn dữ liệu nhập, ghi nhận đã đóng đủ cho nhiều học sinh một lần.
- Thanh toán: giáo viên chọn VietQR hoặc QR tĩnh của ngân hàng, cắt ảnh QR khi không vừa khung (PR #121).
- AI: nối Claude cho nhận xét tháng và chấm ảnh bài làm khi có API key; trên production vẫn dùng bộ mô phỏng.
- Sự cố production: xuất PDF báo lỗi “Không thể lưu PDF vào kho riêng tư”. Nguyên nhân là tên bucket R2 gõ sai trong `.env` trên VPS; đã sửa, ghi thử và xóa thử thành công, bổ sung log mã lỗi R2.
- Tài liệu: báo cáo bảo vệ đồ án (`docs/bao-cao/`); bộ chuẩn bị vấn đáp (`docs/bao-ve/`): kịch bản demo 18 bước, 23 câu hỏi kiến trúc, bản đồ code, 11 luồng đi qua từng file.

**Kết quả và minh chứng:** merge commit `a555951` đã deploy lên VPS; bộ kiểm thử API 411/435 test đạt, 24 test còn lại cần kho R2 thật hoặc bị quá thời gian.

**Góp ý của giảng viên:** *cần bổ sung.*

**Kế hoạch buổi sau:** bảo vệ đồ án.

## Tổng kết

Sau 7 buổi, hệ thống đã chạy thật trên VPS với 6 module và đủ luồng chính: đăng ký – duyệt dịch vụ, lớp – lịch – điểm danh, học phí – thu tiền – QR, kiểm tra online theo kỹ năng, cá nhân hóa BKT và báo cáo tháng PDF.

**Hạn chế còn lại**

- AI thật (Claude) đã viết xong nhưng chưa bật trên production; VPS đang dùng bộ mô phỏng.
- Sự kiện `TuitionChange` và `LearningResultChange` đã ghi vào Outbox nhưng chưa có module nhận.
- Chưa có CI tự động; deploy làm tay bằng Docker Compose.
- 24 test cần kho R2 thật hoặc bị quá thời gian chưa chạy được trên máy phát triển.

**Việc cần làm trước buổi bảo vệ**

- [ ] Kiểm tra cron sao lưu hằng ngày trên VPS (`crontab -l`).
- [ ] Chuẩn bị tài khoản Admin có app TOTP, email thật để demo đăng ký, ảnh QR không vuông, ảnh bài làm.
- [ ] Điền góp ý của giảng viên cho buổi 3–7.
- [ ] Tập demo theo `docs/bao-ve/01-kich-ban-demo.md`, chia phần cho 4 thành viên.
