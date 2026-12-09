# Ba mục của lớp và ba khu Học tập

**Trạng thái: accepted, 09/12/2026.** Đợt thiết kế lại UI/UX (nhận xét của giáo viên hướng dẫn, design system `design-system/education-keeptrack/MASTER.md`). ADR này thay phần bố cục trang lớp trong ADR 0005. Các quyết định khác của ADR 0005 vẫn giữ nguyên: mobile trước, Hôm nay là trang đầu, AI ẩn hẳn khi không có Quyền AI.

## Bối cảnh

ADR 0005 gom các mục của lớp còn năm: Học sinh, Lịch, Học phí, Học tập, Báo cáo. Học tập lại chia thành Đánh giá, Chương trình & kiểm tra và Cá nhân hoá. Vì vậy học phí và báo cáo của một lớp có hai lối vào: tab chính Học phí / Báo cáo, và mục trong trang lớp. Trên điện thoại, năm mục cũng không vừa một hàng. Tên khu Học tập đặt theo nguồn gốc kỹ thuật (có AI hay không), không theo việc giáo viên cần làm.

## Quyết định

- **Trang lớp còn ba mục**: Học sinh · Lịch · Học tập.
- **Học phí của một lớp** (đơn giá, học phí từng tháng, điều chỉnh) nằm trong tab chính **Học phí**, phần "Học phí theo lớp", tại `#/billing/classes/{id}`. Phần "Công nợ mọi lớp" vẫn ở `#/billing`.
- **Báo cáo của một lớp** nằm trong tab chính **Báo cáo**, phần "Báo cáo theo lớp", tại `#/reports/classes/{id}`. Mỗi phần có ô chọn lớp.
- Đầu trang lớp có hai lối tắt "Học phí lớp này" và "Báo cáo lớp này".
- **Học tập chia theo việc của giáo viên**, mỗi tab thuộc đúng một khu:

  | Khu | Tab |
  |---|---|
  | Nội dung | Chương trình lớp · Buổi chương trình · Học liệu (AI) |
  | Kiểm tra | Đề kiểm tra · Ngân hàng câu hỏi |
  | Tiến bộ | Đánh giá (gồm biểu đồ tiến bộ) · Hồ sơ năng lực · Kế hoạch ôn tập (AI) |

  Đường dẫn là `#/classes/{id}/learning/{content|tests|progress}/{tab}`. Bảng này nằm ở một chỗ duy nhất trong code: `learningTabs` trong `ui/src/router.ts`.
- **Quy tắc AI tính theo tab, không theo khu**: Học liệu và Kế hoạch ôn tập ẩn khi không có Quyền AI. Link tới tab đang ẩn mở tab đầu tiên của khu đó, không hiện trang khoá.
- **Link cũ vẫn mở đúng màn hình**:
  - `/tuition`, `/reports` của lớp;
  - `/assessments`, `/program/{tab}`, `/personalization/{tab}`;
  - `/learning/{assessments|program|personalization}/{tab}`.

  Các link này chuyển sang địa chỉ mới, và thanh địa chỉ cũng cập nhật khi đi theo link cũ trong app. `e2e/router-logic.spec.ts` kiểm tra từng kiểu.

## Hệ quả

- Bản thân các màn hình không đổi (Tuition, ReportsScreen, Learning, Personalization); chỉ đổi chỗ đặt và điều hướng. Backend không đổi.
- Trang lớp tìm lại danh sách lớp một lần trước khi báo "Không tìm thấy lớp". Học phí và Báo cáo theo lớp cũng làm như vậy, vì lớp vừa tạo có thể chưa có trong danh sách đã tải.
