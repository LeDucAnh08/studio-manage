# Giao diện khách hàng — audit và cải tiến 19/11/2026

Đã cải tiến trực tiếp lớp giao diện khách hàng với Taste Skill, Unslop và Hallmark, giữ hệ trắng/hồng đỏ, ảnh và nội dung thật, các bố cục và luồng đã duyệt. Đợt này nối tiếp lần chỉnh quản trị cùng ngày, không thay thế các thay đổi trước.

## Hướng và phạm vi

- **Sản phẩm:** khách chọn dịch vụ chụp ảnh/thuê trang phục, chuẩn bị thông tin, thanh toán và theo dõi đơn.
- **Tính cách:** rõ ràng, điềm tĩnh, gần gũi.
- **Chất liệu:** ảnh studio, form dễ đọc, lịch trống thật và giá từ snapshot.
- **Điểm nhấn:** ảnh concept/thợ và số tiền hoặc hành động cần làm ở từng bước.
- **Dấu hiệu chung:** nét mảnh, màu chọn tiết chế, progress và Back nhất quán.

Taste được dùng cho phân cấp chữ, mép nội dung, ảnh thật và trạng thái tương tác. Unslop được dùng để giảm nhiễu ở vùng chọn, chữ và màu; tham khảo Unslop của Damir Sokolovsky (CC BY 4.0). Hallmark dùng nhánh polish/app, giữ cấu trúc và wiring, đối chiếu ảnh và review độc lập. Không ép màn đặt dịch vụ thành một landing page mới.

Ảnh trước/sau từ ứng dụng chính: ba tab Đơn của tôi, hồ sơ đơn chụp/thuê, chọn gói kỉ yếu, danh mục concept, chi tiết gói, chọn giờ, bảng giá, hồ sơ tài khoản, danh mục trang phục. Kiểm tra sâu với lịch thật đi qua hồ sơ thợ, quay lại danh sách thợ, rồi màn chuẩn bị. Ảnh thanh toán dùng fixture cô lập, QR và ngân hàng được ghi rõ là kiểm thử; không dùng QR này để trả tiền và không đưa fixture vào dữ liệu ứng dụng.

## Đã xử lý

| Phát hiện | Cải tiến |
| --- | --- |
| Tab Đơn của tôi xuống hai hàng trên mobile, khoảng trống trước tab lớn | Một hàng, có cuộn ngang khi thiếu chỗ; cỡ chữ 14px mobile, vùng chạm 48px, thu khoảng cách thừa |
| Vùng chọn đơn phủ nền hồng lớn, nhiều chữ đậm | Nền chọn trung tính với vạch màu nhỏ; tiêu đề chính và preview dùng weight 600, giữ nguyên list/preview/progress |
| Vòng focus của nút trong danh sách cuộn có thể bị cắt | Đưa outline vào bên trong nút; giữ focus bàn phím rõ ràng |
| Hover dùng chung có specificity quá cao, lấn màu nút lọc | Hạ specificity bằng :where; component giữ màu hover/selected riêng, nút chính vẫn có hover/active đúng |
| Thanh toán có chữ phụ 9–11px và nhiều mức xám nhạt | Chữ phụ tối thiểu 12px, thông tin ngân hàng 14px, màu chữ theo token customer; tổng tiền/snapshot giữ nguyên |
| Nút sao chép chỉ 32px desktop, 38px mobile | Tăng lên 44×44px ở mọi kích thước; Back và tải QR tối thiểu 44px |
| Dải tiến trình thanh toán bị dồn ở màn nhỏ | Giữ ba bước ngang, chia ba cột với nhãn xuống dòng; countdown có thể xuống dòng thay vì chèn ép |
| Thanh toán và chọn thợ vẫn dùng màu hồng cũ hardcode | Dùng accent/hover token đã chỉnh tương phản, cùng với CustomerButton |
| Form chuẩn bị concept có input 15px trên điện thoại | Input/select/textarea 16px, giữ labels, lỗi, validation và toàn bộ bản nháp |
| Back form thuê và danh sách thợ có vùng chạm thấp | Tăng lên 44px, giữ mũi tên, đích quay lại và quy tắc không gạch chân |
| Hồ sơ đơn concept chưa đánh dấu Đơn của tôi ở navbar | Bổ sung đường dẫn concept vào cùng quy tắc active của hồ sơ đơn chụp/thuê; thêm ba kiểm tra hồi quy |
| Popup thông báo dùng 100vw | Dùng chiều rộng khả dụng do Radix tính; kiểm chứng trong viewport 320px |
| Nút đang xử lý ở thanh toán chỉ giảm opacity | Có màu nền, màu chữ và cursor riêng cho disabled, giữ thuộc tính disabled và handler cũ |

Không đổi điều kiện thanh toán, công thức cọc, countdown/expiresAt, workflow, consent, quyền sở hữu, session guard hoặc API. Không submit đơn, ghi nhận thanh toán, gửi email hay sửa dữ liệu chính. Lựa chọn thử và nội dung nhập chỉ ở context trình duyệt kiểm thử.

## Kiểm chứng

- **Build production:** thành công; log `build.log`. Còn cảnh báo bundle/circular chunk/Browserslist đã có.
- **Component:** bộ 10 file có 178 kiểm tra qua; chạy lại Header có 30 kiểm tra qua, gồm ba kiểm tra mới. Tổng 181 kiểm tra phân biệt trên các phần liên quan. Log `component-tests.log`, `header-tests.log`.
- **Lint/format:** ESLint cho Header và test, Prettier cho mọi file sửa, git diff whitespace đã qua.
- **Đơn hàng / chọn gói / catalog có ngày thuê:** 15 tổ hợp route × kích thước 320, 390, 768, 1024, 1440 không tràn ngang. Tab một hàng; ArrowRight rồi Enter chuyển đúng tab và URL.
- **Hover bộ lọc:** độ tương phản đo trong browser đạt khoảng 14,9:1 cho chưa chọn và 15,9:1 cho đã chọn. Màu hover không bị nút dùng chung lấn át.
- **Luồng concept thật:** thời gian đã tải xong; hồ sơ thợ và bước chuẩn bị ở 1440/390/320 không tràn ngang; không tự chọn thợ; chọn từ hồ sơ quay lại danh sách trước khi đi tiếp. Input mobile đo được 16px; bản nháp liên hệ tồn tại sau reload.
- **Thanh toán cô lập:** 1440/1024/768/390/320 không tràn ngang; cả hai nút sao chép đo được 44×44px. Countdown đổi sau hai giây, reload giữ deadline, hết hạn ẩn QR và hiện Đặt lại dịch vụ. Không có request thay đổi nghiệp vụ.
- **Review độc lập:** ship, không còn phát hiện mở trong phạm vi polish. Đã chụp lại lịch khi tải xong và màn chuẩn bị theo đề nghị của reviewer.

Chi tiết browser: `after/verification.json`, `after/concept-flow-results.json`, `after/payment-results.json`, `after/results.json`. Ảnh nằm trong `before/` và `after/`; `comparison.html` ghép các cặp tiêu biểu.

## Giới hạn và việc còn lại

Hallmark static scan vẫn báo các literal màu và spacing cũ trong stylesheet hiện hữu; chưa có chứng nhận Hallmark PASS. Hai lỗi phụ mà scan chỉ ra ở width popup và disabled style đã được sửa. Lượt scan cuối được lưu nguyên ở `hallmark-after.json`; không sửa công cụ hoặc làm yếu kiểm tra để lấy điểm. Render tier riêng của Hallmark thiếu puppeteer-core trong môi trường này; dùng Playwright/Chrome sẵn có của dự án để chụp và kiểm chứng. Không chạy gate dành cho website marketing của Taste lên form/bảng hiện hữu.

Đợt này không phải kiểm toán toàn bộ mọi vai trò, mọi trạng thái bàn giao/hoàn tiền hoặc mọi phương thức thanh toán. Các test hiện có bảo vệ snapshot/countdown/rebooking/validation vẫn được giữ. Không thêm ảnh tạo bằng AI, nhận xét, chứng chỉ thợ hay số liệu studio mới.
