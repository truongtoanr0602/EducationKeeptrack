# Phiếu đăng ký đề tài: Học máy nâng cao

**Nhóm thực hiện (4 thành viên):** Nam, Toản, Quang, Bình
**Thời lượng:** 7 buổi

## 1. Tên đề tài

**Cá nhân hoá kế hoạch ôn tập bằng mô hình theo dõi tri thức (Knowledge Tracing) trong hệ thống quản lý lớp học EducationKeeptrack: so sánh mô hình Bayes, mô hình liên tục và mô hình học sâu**

## 2. Nhóm kỹ thuật

- **Chính:** mô hình xác suất cho dữ liệu chuỗi (Bayesian Knowledge Tracing, một dạng mô hình Markov ẩn hai trạng thái) và suy diễn Bayes.
- **Mở rộng để so sánh:** mô hình liên tục (Beta-Binomial, mô hình đáp ứng câu hỏi IRT) và học sâu cho chuỗi (Deep Knowledge Tracing dùng LSTM).
- **Ứng dụng:** xếp hạng và gợi ý (chọn kỹ năng cần ôn, chọn học liệu).
- **Ngoài phạm vi:** AI chấm bài từ ảnh (tạm dừng).

## 3. Mô tả ngắn bài toán

Giáo viên dạy thêm có kết quả theo kỹ năng của từng học sinh qua các bài đánh giá và phải chọn tối đa hai kỹ năng cần ôn mỗi tuần. Hệ thống hiện chỉ có một **quy tắc cố định** (đạt khi hai lần đánh giá gần nhất đều đúng từ 80%), cho ba kết luận rời rạc và không cho biết em nào cần ôn trước.

Đề tài xây dựng và đánh giá mô hình học máy để:

1. **Dự đoán** học sinh có đạt ở lần đánh giá kế tiếp của một kỹ năng hay không (nhiệm vụ A).
2. **Xếp hạng** kỹ năng cần ôn trong số các kỹ năng của một học sinh (nhiệm vụ B).

Quy tắc vẫn giữ thẩm quyền kết luận "đạt"; mô hình chỉ xếp thứ tự và giải thích. Đầu ra là dự thảo kế hoạch ôn tập tuần để giáo viên sửa và duyệt.

**Đã có sẵn trong dự án (nền tảng, không tính là việc mới):**

- BKT hai trạng thái viết bằng C#, kèm bộ xếp hạng và bộ dựng kế hoạch, nối vào API (`POST /review-plans/draft`) và giao diện ([PR #76](https://github.com/truongtoanr0602/EducationKeeptrack/pull/76)).
- Công cụ đánh giá `tools/MlEval` trên học sinh mô phỏng và báo cáo `docs/ml/danh-gia-mo-hinh.md`.

**Kết quả hiện có và khoảng trống cần giải quyết:** trên dữ liệu mô phỏng, BKT cho xác suất tốt hơn các cách đơn giản (log loss 0,49 so với 0,68), nhưng thứ hạng (AUC) chỉ ngang và học tham số không giúp. Chưa có dữ liệu thật, chưa so với mô hình khác, chưa kiểm định thống kê. Đó là phần đề tài này làm tiếp.

## 4. Dataset dự kiến

| Nguồn | Vai trò | Ghi chú |
|---|---|---|
| **Dữ liệu mô phỏng** (`tools/MlEval`, hai bộ sinh) | Kiểm tra mô hình khi biết sự thật ẩn; thử độ nhạy với giả định sai | Đã có. Sinh lại được bằng hạt giống |
| **Bộ dữ liệu công khai về dạy học** (dự kiến một đến hai bộ trong: ASSISTments, EdNet, Junyi Academy) | Đánh giá trên dữ liệu thật quy mô lớn: lịch sử trả lời theo học sinh và kỹ năng | Định dạng mỗi lượt trả lời đúng/sai tương ứng *n* = 1 trong mô hình hiện tại. **Cần kiểm tra điều khoản sử dụng, định dạng và kích thước trước khi chốt** |
| **Lớp thí điểm của dự án** (1 đến 2 học sinh, Toán lớp 2) | Chạy thử toàn bộ quy trình trên dữ liệu thật của hệ thống | Quá ít để kết luận thống kê; chỉ dùng mô tả và minh hoạ. Dữ liệu ẩn danh |

Chia dữ liệu theo **học sinh** (không chia theo lượt trả lời) để tránh rò rỉ; lặp lại trên nhiều hạt giống và báo cáo trung bình kèm độ lệch chuẩn.

## 5. Công nghệ, framework

| Lớp | Công nghệ |
|---|---|
| Hệ thống hiện có | .NET 10, ASP.NET Core, EF Core, PostgreSQL; React 19, TypeScript, Vite; xUnit và Playwright để kiểm thử |
| Thí nghiệm học máy (dự kiến) | Python, NumPy, Pandas, SciPy, scikit-learn (độ đo, hồi quy logistic), PyTorch (LSTM cho Deep Knowledge Tracing), pyBKT (đối chiếu bản BKT viết bằng C#), Jupyter, Matplotlib |
| Đánh giá | AUC, log loss, Brier, độ hiệu chỉnh (calibration), precision@2; kiểm định ghép cặp (bootstrap, Wilcoxon) |
| Tích hợp | Mô hình đưa vào hệ thống qua interface, mô hình ngôn ngữ chỉ là bộ giải thích tuỳ chọn (không có nhà cung cấp bắt buộc) |

## 6. Sản phẩm dự kiến

1. **Mã nguồn** trong kho dự án: BKT hiện có, các mô hình mở rộng và công cụ đánh giá tái lập được bằng một lệnh.
2. **Báo cáo so sánh mô hình** trên dữ liệu mô phỏng và dữ liệu công khai, có kiểm định thống kê, nêu rõ khi nào mô hình nào tốt hơn và khi nào không.
3. **Tính năng gợi ý kế hoạch ôn tập bằng AI** chạy trong ứng dụng, kèm giải thích vì sao chọn từng kỹ năng.
4. **Giao diện** so sánh và giải thích dự đoán.
5. **Tài liệu và bản trình bày** cùng demo.

## 7. Phân công 7 buổi cho 4 thành viên

**Vai trò chính** (có thể điều chỉnh theo thế mạnh):

- **Nam:** dữ liệu và thực nghiệm (bộ dữ liệu, tiền xử lý, kiểm định thống kê).
- **Toản:** tích hợp hệ thống và điều phối (API, hạn mức lượt, kiểm thử, triển khai).
- **Quang:** mô hình học máy (BKT, mô hình liên tục, Deep Knowledge Tracing).
- **Bình:** giao diện, trực quan hoá, tài liệu và trình bày.

| Buổi | Mục tiêu | Nam | Toản | Quang | Bình | Sản phẩm cuối buổi |
|---|---|---|---|---|---|---|
| **1** | Chốt phạm vi, thống nhất nền tảng | Chọn và tải bộ dữ liệu công khai, kiểm tra điều khoản | Dựng môi trường chạy, chốt interface mô hình và dữ liệu vào ra | Đọc lại BKT hiện có, viết đặc tả các mô hình mở rộng | Phác thảo giao diện so sánh và giải thích | Bản đặc tả, môi trường chạy được, danh sách dữ liệu đã chốt |
| **2** | Dữ liệu và baseline trên dữ liệu thật | Tiền xử lý về định dạng chung, chia theo học sinh | Tự động hoá chạy lại thí nghiệm và lưu kết quả | Chạy baseline (hằng số, lần gần nhất, trung bình, BKT), đối chiếu với pyBKT | Biểu đồ ROC và hiệu chỉnh cho baseline | Bảng baseline trên dữ liệu công khai |
| **3** | Mô hình mở rộng | Cài Deep Knowledge Tracing (LSTM) bằng PyTorch | Gắn interface cho phép thay mô hình trong hệ thống | Cài mô hình liên tục (Beta-Binomial hoặc IRT) | Giao diện hiển thị hai mô hình cạnh nhau | Ba nhóm mô hình chạy được trên cùng dữ liệu |
| **4** | Đánh giá nghiêm ngặt | Kiểm định ghép cặp, khoảng tin cậy, độ nhạy trọng số xếp hạng | Đo thời gian đáp ứng khi dựng kế hoạch bằng mô hình mới | Phân tích bỏ từng thành phần (ablation) và tinh chỉnh | Trực quan hoá kết quả, đường hiệu chỉnh | Báo cáo kết quả có ý nghĩa thống kê |
| **5** | Phản hồi và giải thích | Thiết kế tiêu chí đo chất lượng giải thích, dữ liệu phản hồi mô phỏng | Bộ giải thích dùng mô hình ngôn ngữ (tuỳ chọn) kèm kiểm tra không bịa dữ kiện | Thử học từ phản hồi (bandit ngữ cảnh, đánh giá ngoại tuyến) | Giao diện giáo viên chấp nhận hoặc sửa gợi ý | Luồng phản hồi chạy thử, kết quả thử học từ phản hồi |
| **6** | Hoàn thiện và chạy thử | Phân tích dữ liệu lớp thí điểm (ẩn danh) | Kiểm thử đầu-cuối, sửa lỗi, chuẩn bị triển khai | Chốt mô hình mặc định, kiểm tra độ ổn định | Kịch bản demo và hoàn thiện giao diện | Bản chạy được trọn vẹn, kịch bản demo |
| **7** | Báo cáo và bảo vệ | Viết phần dữ liệu và thực nghiệm | Viết phần hệ thống và tích hợp | Viết phần mô hình | Làm slide, dẫn demo, rà soát tài liệu cuối | Báo cáo cuối, slide, demo, tập dượt |

## 8. Rủi ro và phương án

| Rủi ro | Phương án |
|---|---|
| Bộ dữ liệu công khai không dùng được hoặc quá nặng | Dùng bộ nhỏ hơn hoặc chỉ một phần; dữ liệu mô phỏng vẫn đủ để so sánh mô hình |
| Deep Knowledge Tracing không hơn BKT với lượng dữ liệu hiện có | Báo cáo kết quả âm một cách trung thực; đó vẫn là phát hiện hợp lệ |
| Dữ liệu thật của dự án quá ít | Chỉ dùng để minh hoạ quy trình, không kết luận thống kê |
| Không có nhà cung cấp mô hình ngôn ngữ | Giữ bộ giải thích bằng câu mẫu; phần LLM là tuỳ chọn |
| Nhiều việc dồn vào buổi 7 | Báo cáo viết dần từ buổi 2; buổi 6 chốt mã nguồn, không thêm tính năng |
