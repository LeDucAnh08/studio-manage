# Hoàn thiện giao diện khách hàng — 19/11/2026

Triển khai theo Taste Skill, Unslop và Hallmark trên giao diện hiện có: giữ bảng màu studio, ưu tiên ảnh thật, giảm độ nặng của chữ và thống nhất khoảng cách.

## Thay đổi

- **Đơn của tôi:** thêm ảnh 72 × 88px cho đơn kỉ yếu, concept và thuê trang phục; tiêu đề 18px, phần xem nhanh 24px. Ảnh lỗi hoặc thiếu chuyển sang biểu tượng theo dịch vụ, không làm mất nhãn đơn.
- **Luồng đặt concept:** các bước chọn lịch, chọn nhiếp ảnh gia, chuẩn bị và xem lại dùng chung khung nội dung 1248px và mép căn chỉnh. Tiêu đề trang 32px trên desktop, 28px trên điện thoại; tiêu đề phần 22/20px.
- **Thẻ nhiếp ảnh gia:** chân dung lớn, tên và giới thiệu dễ đọc, đường dẫn hồ sơ riêng; khi chỉ một người còn lịch, thẻ mở rộng có chủ đích. Điện thoại xếp ảnh trên thông tin và giữ thanh Tiếp tục hiện có.
- **Điều khiển:** nút chính cao tối thiểu 48px, đường viền phụ màu trung tính, trạng thái tắt rõ ràng; giữ focus bàn phím.

Các luồng, số tiền trong snapshot, quyền truy cập, điều kiện đặt lịch/thanh toán và liên kết Quay lại được giữ nguyên.

## Dữ liệu ảnh

API danh sách bổ sung trường tùy chọn `thumbnailUrl`, không sửa snapshot. Đơn kỉ yếu tìm ảnh đầu trong gallery của Package theo ID liên kết. Đơn thuê lấy ảnh Costume ở dòng đầu đang hiển thị (quote nếu có, nếu không dùng requestedLines). Mỗi danh sách dùng một truy vấn gộp. Concept dùng `snapshot.imageUrl` sẵn có. Đây là ảnh minh họa catalog; tên, lịch và số tiền vẫn lấy từ đơn. Catalog cũ thiếu ảnh dùng biểu tượng.

## Kiểm chứng

- 114 kiểm thử frontend qua, gồm thumbnail lỗi/đổi nguồn, danh sách đơn và luồng concept.
- 3 kiểm thử backend qua, gồm liên kết đúng ID, truy vấn gộp và bảo toàn bộ lọc chủ đơn thuê.
- Production build frontend qua. Vite còn cảnh báo chunk lớn/circular chunk có sẵn; không thay đổi cách chia bundle trong đợt chỉnh giao diện này.
- ESLint không có lỗi (6 cảnh báo sẵn có); TypeScript frontend và backend qua.
- Kiểm tra định dạng toàn frontend còn báo `src/services/photographerPortfolioService.ts`, tệp không thuộc thay đổi này. Các tệp giao diện mới đã qua kiểm tra định dạng.
- Trình duyệt thật: 15 tổ hợp trang/kích thước từ 320–1440px không tràn ngang; tab hoạt động bằng bàn phím; thông báo nằm trong màn hình 320px.
- Luồng concept: 4 bước × 3 kích thước (1440/390/320px), không lỗi JavaScript hoặc tràn ngang; giữ bản nháp sau reload; trường nhập mobile 16px. Không gửi đơn hoặc thực hiện thanh toán trong kiểm tra.
- Local hiện không có concept order. Ảnh đơn concept có dữ liệu dùng GET-only browser fixture và ảnh gói thật, tách khỏi kết quả dữ liệu thật; không thêm/sửa bản ghi trong `studio_db`.

Xem [so sánh trực quan](comparison.html), [kết quả responsive](after/verification.json), [luồng concept](after/concept-flow-results.json) và [fixture concept](after/concept-fixture-results.json).

Ảnh trước dùng lại từ đợt audit ngay trước, không tạo bản sao. Ổ C còn rất ít dung lượng; đã nén thư mục build/cache và các gói phụ thuộc có thể tái tạo để hoàn thành kiểm tra. Không xóa dữ liệu ứng dụng.
