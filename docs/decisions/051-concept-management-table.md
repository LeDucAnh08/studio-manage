# ADR-051: Quản lý concept dạng bảng

Accepted — 08/12/2026, Asia/Ho_Chi_Minh.

Người dùng yêu cầu đưa màn "Quản lý concept" về dạng bảng như các màn quản trị khác. Quyết định này thay thế phần bố cục hai vùng (danh sách thumbnail trái, trình chỉnh sửa phải) của ADR-030; phạm vi nội dung và các quy tắc lưu của ADR-030 giữ nguyên.

- Giữ route `/settings/concepts`. Màn dùng mẫu chung của trang quản trị (như Gói chụp kỷ yếu): `PageHeader` với nút "Thêm concept", ô tìm theo tên, `DataTable` phân trang phía client.
- Cột: ảnh bìa, tên + mô tả ngắn, (khi API báo `conceptServicesInline`) giá/thời lượng/số người/số ảnh chỉnh sửa, số ảnh tham khảo, trạng thái đã lưu (Đang mở/Đang ẩn), thao tác. Thao tác gồm "Sửa" và "Xem trang khách" (chỉ khi concept đang mở).
- Thêm/Sửa mở Modal cỡ lớn chứa bốn tab cũ: Thông tin chung, Nội dung giới thiệu, Ảnh tham khảo, Hướng dẫn chuẩn bị. Giữ kiểm tra hợp lệ, tự chuyển tab có lỗi, tối đa 24 ảnh, chặn gửi lặp và tái dùng khóa idempotency khi lưu hoặc tải lại lỗi. Lưu thành công thì đóng modal và tải lại bảng; lỗi thì giữ modal và dữ liệu đã nhập.
- Đóng modal (Esc, nút đóng, bấm ngoài, "Hủy thay đổi") khi có thay đổi phải xác nhận "Bỏ thay đổi chưa lưu?". Cảnh báo rời/tải lại trang vẫn áp dụng khi modal có thay đổi.
- Không thêm nút xóa concept: chưa có API xóa và concept còn được đơn cũ tham chiếu; ngừng bán bằng cách tắt hiển thị.
- Không đổi API, dữ liệu, luồng đặt lịch, hồ sơ thợ, thanh toán hay email.

Kiểm chứng: kiểm thử component `ConceptManagePage.test.tsx` (bảng, tìm kiếm, link trang khách, sửa qua tab, lưu/ẩn, thêm mới, xác nhận bỏ thay đổi, gửi lại sau lỗi, kiểm tra ảnh và tên, trường dịch vụ inline), TypeScript và ESLint.
