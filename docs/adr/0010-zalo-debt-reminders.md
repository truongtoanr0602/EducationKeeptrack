# Nhắc nợ qua Zalo do giáo viên tự gửi

**Trạng thái: accepted, 09/12/2026.** Một phần của đợt thiết kế lại UI/UX (`design-system/education-keeptrack/MASTER.md`).

## Bối cảnh

Giáo viên dạy thêm nhắc học phí phụ huynh chủ yếu bằng Zalo. Trước đây giáo viên phải tự gõ lời nhắc, tự chép số tiền và tự chụp mã QR chuyển khoản. Ứng dụng đã tạo được VietQR có sẵn số tiền và nội dung (`POST /api/billing/classes/{id}/transfer-request`).

Muốn máy chủ tự gửi tin Zalo thì phải dùng Zalo Official Account và dịch vụ ZNS. Cách này cần đăng ký doanh nghiệp, Zalo phải duyệt từng mẫu tin, và mỗi tin đều mất phí. Nó cũng khiến máy chủ giữ số điện thoại phụ huynh để gửi đi, và tin đến từ một tài khoản lạ chứ không phải từ giáo viên.

## Quyết định

- **Ứng dụng soạn lời nhắc, giáo viên tự gửi từ Zalo của mình.** Máy chủ không gửi tin nào và không gọi dịch vụ bên ngoài.
- Lời nhắc nằm trong popup "Yêu cầu chuyển khoản". Nội dung gồm lớp, tên học sinh, số tiền, tài khoản nhận và nội dung chuyển khoản, cùng đúng ảnh QR mà popup đang hiện. Giáo viên sửa được lời nhắc trước khi gửi.
- Ba cách gửi:
  - **bảng chia sẻ của máy** (Web Share API), gửi cả chữ và ảnh QR;
  - **mở chat Zalo** `https://zalo.me/<số điện thoại phụ huynh>` và chép sẵn lời nhắc, vì `zalo.me` không điền sẵn nội dung được;
  - **chép lời nhắc** và **tải ảnh QR**.
- **Chỉ lưu sự kiện "đã nhắc"**: học sinh, lớp, tháng, số tiền và thời điểm, trong bảng `billing."DebtReminders"`. Thẻ công nợ hiện "Đã nhắc phụ huynh ngày …". Nội dung lời nhắc không được lưu.
- Một lần nhắc được ghi khi bảng chia sẻ báo đã gửi, hoặc khi giáo viên bấm "Đã gửi xong: ghi là đã nhắc hôm nay". Ứng dụng không biết tin đã tới phụ huynh hay chưa.
- Chưa có nhắc hàng loạt: Zalo không có cách gửi một lần cho nhiều người, nên mỗi em vẫn phải gửi riêng.

## Hệ quả

- Không tốn phí, không cần đăng ký với Zalo. Tin đến từ chính giáo viên, phụ huynh nhận ra người gửi.
- Lần nhắc ghi nhận được là lần giáo viên xác nhận, không phải bằng chứng phụ huynh đã đọc.
- Mã QR vẫn không xác nhận tiền đã về. Giáo viên kiểm tra tài khoản rồi mới ghi nhận tiền, như trước.
- Nếu sau này muốn gửi tự động (ZNS), bảng `DebtReminders` dùng tiếp được, chỉ cần thêm kênh gửi và trạng thái giao tin.
