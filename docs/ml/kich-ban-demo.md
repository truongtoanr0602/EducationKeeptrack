# Kịch bản demo môn Học máy nâng cao

Người dẫn: Trần An Bình. Thời lượng dự kiến: 7 phút trình chiếu và thao tác, 3 phút hỏi đáp. Demo toàn hệ thống của môn máy chủ nằm ở [01-kich-ban-demo.md](../bao-ve/01-kich-ban-demo.md).

## Chuẩn bị

- Một lớp Toán lớp 2 có hai học sinh mẫu, tên giả. Không dùng tên hoặc số điện thoại học sinh thật.
- Đã khai báo chương trình, đánh dấu ít nhất 4 kỹ năng "đã dạy" và có học liệu **đã duyệt** cho từng kỹ năng.
- Lịch lớp có ít nhất một buổi trong tuần demo.
- Admin đã bật quyền AI và cấp ít nhất 2 lượt kế hoạch. Mỗi lần gợi ý thành công tốn 1 lượt.
- Đã nhập và **xác nhận** kết quả theo bảng dưới, để số trên màn hình khớp với phần nói.
- Nhập các kết quả này ở màn đánh giá thủ công, không dùng đề online: kết quả đề online được tính gộp nên kết luận của quy tắc sẽ khác bảng.

| Kỹ năng | Kết quả của học sinh 1 | Xác suất nắm (BKT) | Quy tắc kết luận |
|---|---|---|---|
| A | 9/10, 9/10 | trên 99% | Đạt |
| B | 4/8, 5/8 | 62% | Chưa đạt |
| C | 3/6 | 26% | Chưa đủ dữ liệu |
| D | chưa làm | 30% | Chưa đủ dữ liệu |

Xác suất tính bằng `KnowledgeTracing.cs` với tham số mặc định. Phần trăm này không phụ thuộc ngày; điểm ưu tiên thì có, vì tính cả số ngày từ lần đánh giá cuối.

## Các bước

| Bước | Thời gian | Thao tác | Lời dẫn |
|---|---|---|---|
| 1 | 0:00–1:00 | Mở slide đặt vấn đề | "Giáo viên chỉ có thời gian ôn tối đa hai kỹ năng mỗi tuần cho mỗi em. Câu hỏi là chọn kỹ năng nào." |
| 2 | 1:00–2:00 | Vào lớp, chọn Học tập, Tiến bộ, Hồ sơ năng lực | "Quy tắc hiện tại chỉ có ba kết luận. B chưa đạt, C và D chưa đủ dữ liệu, nhưng quy tắc không cho biết nên ôn gì trước." |
| 3 | 2:00–3:30 | Mở Kế hoạch ôn tập, bấm **Gợi ý bằng AI** | "Hệ thống tính xác suất nắm từng kỹ năng, xếp hạng rồi soạn dự thảo. Chưa có gì được lưu." |
| 4 | 3:30–4:30 | Chỉ vào "Vì sao AI chọn các kỹ năng này" | "D và C được chọn, B thì không. A đã đạt nên không phải ứng viên. Giáo viên thấy được lý do, không phải tin mù quáng." |
| 5 | 4:30–5:15 | Sửa một mục, lưu dự thảo, bấm duyệt | "Giáo viên là người quyết định cuối cùng." |
| 6 | 5:15–7:00 | Mở slide ROC và hiệu chỉnh | "BKT hơn quy tắc cũ, nhưng chỉ ngang cách lấy lần gần nhất về thứ hạng. Khi dữ liệu không khớp giả định, mô hình quá tự tin. Đây là kết quả trên dữ liệu mô phỏng." |

## Phương án dự phòng

| Sự cố | Cách xử lý |
|---|---|
| Mất mạng hoặc trang không mở | Dùng ảnh chụp màn hình bước 2 đến 5, chuẩn bị trước |
| Hết lượt AI | Nhờ Admin cấp thêm, hoặc mở kế hoạch đã lưu sẵn |
| Báo không có gì để ôn | Kiểm tra kết quả đã xác nhận và kỹ năng đã đánh dấu "đã dạy" chưa |

## Câu hỏi dự kiến

**Vì sao chọn BKT mà không dùng mạng nơ-ron?** Mỗi kỹ năng chỉ có 1 đến 3 lần đánh giá. BKT có bốn tham số, chạy được với ít dữ liệu và giải thích được. Deep Knowledge Tracing cần lượng dữ liệu lớn hơn nhiều.

**Bốn tham số mặc định lấy từ đâu?** Nhóm chọn: 0,30; 0,20; 0,20; 0,10. Hệ thống chỉ học tham số riêng khi lớp có từ 100 lịch sử kỹ năng, vì thử nghiệm không cho thấy AUC tốt hơn.

**Nếu BKT chỉ ngang "lần gần nhất" thì dùng để làm gì?** BKT gộp mọi lần đánh giá thành một xác suất, dùng được cả khi chưa có kết quả, và cho biết độ bất định để quyết định kỹ năng nào cần kiểm tra thêm. Lợi ích về độ chính xác thì chưa chứng minh được trên dữ liệu thật.

**Điểm yếu lớn nhất là gì?** Mô hình chỉ có hai trạng thái. Em làm đúng 13/20 câu được tính là nắm 98%. Vì vậy quy tắc 80% vẫn giữ quyền kết luận "đạt".

**Có gửi thông tin học sinh ra ngoài không?** Phần gợi ý kế hoạch chạy hoàn toàn trong hệ thống, lời giải thích dùng câu mẫu, không gọi mô hình ngôn ngữ bên ngoài.

## Trước buổi trình bày

- [ ] Nhập dữ liệu mẫu và chạy thử toàn bộ một lần trên đúng máy sẽ dùng.
- [ ] Chụp ảnh màn hình dự phòng cho bước 2 đến 5.
- [ ] Kiểm tra còn ít nhất 2 lượt kế hoạch.
- [ ] Tập nói đúng thời gian.
