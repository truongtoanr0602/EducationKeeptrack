# Trực quan hoá kết quả đánh giá mô hình

Người thực hiện: Trần An Bình (giao diện, trực quan hoá, tài liệu và trình bày). Ngày 31/12/2026.

Ba biểu đồ dưới đây vẽ từ đúng các dự đoán đã tạo ra bảng số trong [danh-gia-mo-hinh.md](danh-gia-mo-hinh.md): 30 hạt giống, dữ liệu **mô phỏng**, không có học sinh thật. Vẽ lại bằng:

```powershell
dotnet run --project tools/MlEval -c Release -- docs/ml/danh-gia-mo-hinh.md 30 docs/ml/bieu-do
```

## 1. Phân biệt đạt và không đạt

![Đường ROC của bốn phương pháp trên hai bộ dữ liệu](bieu-do/roc.svg)

- BKT, "lần gần nhất" và "trung bình các lần" gần như chồng lên nhau. BKT **không** xếp hạng tốt hơn rõ rệt.
- Quy tắc hiện tại kém hơn hẳn, vì chỉ cho ba kết luận: đạt, chưa đạt, chưa đủ dữ liệu.

| AUC | Đúng giả định | Sai giả định |
|---|---|---|
| BKT mặc định | 0,862 | 0,879 |
| Lần gần nhất | 0,858 | 0,855 |
| Trung bình các lần | 0,847 | 0,871 |
| Quy tắc hiện tại | 0,724 | 0,677 |

## 2. Xác suất có đáng tin không

![Biểu đồ hiệu chỉnh của ba phương pháp trên hai bộ dữ liệu](bieu-do/hieu-chinh.svg)

Sai số hiệu chỉnh (ECE) là khoảng cách trung bình tới đường chéo, càng nhỏ càng tốt.

| ECE | Đúng giả định | Sai giả định |
|---|---|---|
| BKT mặc định | **0,081** | 0,091 |
| Lần gần nhất | 0,191 | **0,062** |
| Trung bình các lần | 0,268 | 0,100 |

- Khi dữ liệu đúng giả định, xác suất của BKT đáng tin nhất.
- Khi dữ liệu sai giả định, BKT **quá tự tin**: ở nhóm dự đoán khoảng 87%, chỉ khoảng 52% thực sự đạt.
- Nguyên nhân là mô hình chỉ có hai trạng thái biết và chưa biết. Ví dụ, một em làm đúng 13/20 câu (65%) được tính xác suất nắm kỹ năng là 98%, dù chưa đạt ngưỡng 80%.

## 3. Log loss

![Log loss của sáu phương pháp trên hai bộ dữ liệu](bieu-do/log-loss.svg)

- Bộ đúng giả định: BKT mặc định tốt hơn "lần gần nhất" rõ rệt (0,49 so với 0,68).
- Bộ sai giả định: BKT mặc định nhỉnh **kém** hơn (0,48 so với 0,46), chênh lệch nhỏ hơn độ lệch chuẩn. BKT học tham số thấp nhất (0,44).

## 4. Kết luận dùng khi trình bày

**Nên nói**

- BKT hơn hẳn quy tắc hiện tại khi xếp thứ tự kỹ năng cần ôn.
- BKT phù hợp với vai trò gợi ý: quy tắc vẫn quyết định "đạt", giáo viên vẫn là người duyệt.

**Không nên nói**

- "BKT chính xác hơn mọi cách đơn giản": AUC chỉ ngang "lần gần nhất".
- "Xác suất của BKT luôn đáng tin hơn": chỉ đúng khi dữ liệu khớp giả định của mô hình.
- "Đã chứng minh hiệu quả với học sinh": chưa có dữ liệu thật.

## 5. Điểm cần nhóm sửa trong tài liệu hiện có

| Tài liệu | Nội dung | Đề nghị |
|---|---|---|
| `danh-gia-mo-hinh.md`, mục Hạn chế | "Lợi thế đo được của BKT là xác suất được hiệu chỉnh tốt hơn" | Thêm "khi dữ liệu đúng giả định". Câu này do `tools/MlEval/Program.cs` sinh ra nên cần sửa ở đó |
| `co-che-ca-nhan-hoa-ai.md`, mục 6 | Chỉ dẫn số liệu của bộ đúng giả định khi nói về hiệu chỉnh | Thêm kết quả của bộ sai giả định |
| `doc/Bao_cao_hoc_may_nang_cao.docx` (nhánh `docs/bao-cao-hoc-may-nang-cao`), mục 1.1 và 4.3 | "Dự án chưa có đo đạc về chất lượng mô hình" | Sửa thành "chưa đo trên dữ liệu thật; đã đánh giá trên dữ liệu mô phỏng", kèm biểu đồ ở đây |
| Như trên, mục 4.4 | Nhận xét "bị đánh dấu lỗi thời" khi kết quả thay đổi | Mã hiện chỉ đánh dấu **bản PDF đã xuất** là lỗi thời, chưa đánh dấu nhận xét |

## 6. Chưa làm

- Chưa có dữ liệu công khai (ASSISTments, EdNet hoặc Junyi) nên chưa có biểu đồ trên dữ liệu thật.
- Chưa có Beta-Binomial, IRT hay Deep Knowledge Tracing nên chưa có giao diện đặt hai mô hình cạnh nhau.
- Chưa chạy kiểm định thống kê ghép cặp.
