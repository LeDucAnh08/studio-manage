# ADR-048: Sale điều phối và yêu cầu đặt hộ có khách xác nhận

Phần khách xác nhận trước khi tạo đơn đặt hộ được thay thế bởi ADR-050 theo yêu cầu ngày 2026-12-08.

Accepted — 03/12/2026, Asia/Bangkok. Người dùng chốt phạm vi và yêu cầu triển khai kế hoạch trong chat.

## Quyết định

- Bổ sung Sale **7** cho MySQL. Giữ nguyên 0 Superadmin, 1 Admin, 3 Thợ chụp, 6 Khách hàng; không dùng lại 2/4/5 hoặc khôi phục tài khoản đã xóa. Mỗi tài khoản có một vai trò, Admin cấp tài khoản Sale qua quản lý Người dùng hiện có.
- Sale xem toàn bộ đơn kỉ yếu, concept và thuê; duyệt/báo giá ở nơi có luồng này, phân công ekip theo cơ chế từng dịch vụ, chuẩn bị trang phục, giao–nhận trả đơn thuê và sửa roster đúng giai đoạn. Không tự thay thợ concept khách đã chọn. Không thêm bước duyệt vào checkout thuê/concept tự động.
- Sale chỉ xem số tiền trên từng đơn. Thu chi, ghi nhận tiền, đối soát SePay, hoàn tiền, chốt khoản phát sinh, hủy ngoại lệ liên quan hoàn tiền, tài khoản, sửa catalog/kho và duyệt portfolio tiếp tục thuộc Admin. Sale không chấp nhận điều khoản/nghiệm thu thay khách hoặc cập nhật công việc chụp/bàn giao ảnh.
- Sale chọn tài khoản Khách hàng đang hoạt động để soạn yêu cầu bằng form dịch vụ hiện có. Khách chưa có tài khoản tự đăng ký hoặc nhờ Admin tạo. Bản nháp/gửi không tạo đơn, yêu cầu thanh toán hay giữ tài nguyên.
- Mỗi bản gửi giữ nguyên payload và bản tóm tắt giá/điều khoản. Chỉnh sửa tạo phiên bản mới; xác nhận phiên bản cũ bị chặn. Khách yêu cầu chỉnh sửa bằng lý do hoặc xác nhận sau khi đồng ý nội dung trên web. Hệ thống kiểm tra lại giá/điều khoản/availability bằng checkout hiện có; không tự áp giá mới.
- Xác nhận và tạo đơn nằm trong cùng transaction có khóa tài nguyên. Đơn thuộc khách; lịch sử chỉ rõ khách xác nhận và Sale gửi bản tương ứng. Retry/đồng thời chỉ tạo một đơn. Lịch sử bản gửi và danh sách học sinh không bị ghi đè theo tên.

## Dữ liệu và API

Migration cộng thêm `003-sale-proposals.sql` mở CHECK role 7, thêm `sales_order_proposals` và `sales_proposal_revisions`. Không sửa nội dung/checksum 001/002. Chạy `node ops/mysql-sales.cjs` để lấy fingerprint, sau đó `node ops/mysql-sales.cjs --apply --fingerprint=<giá trị vừa kiểm tra>` với cấu hình MySQL hiện có trong `backend/.env`; không tạo cấu hình DB mới, không seed tài khoản.

`/api/sales/order-proposals`: danh sách có phân trang; POST lưu nháp; GET `/:id` đọc theo quyền. POST `/:id/save|send|withdraw` cho 0/1/7; POST `/:id/confirm|decline` chỉ cho đúng khách role 6. Mọi lệnh có `expectedVersion`; confirm yêu cầu `accepted: true`. `/customers` trả thông tin chọn khách giới hạn, không mở API quản lý tài khoản cho Sale. `/dashboard` chỉ thống kê vận hành cho 0/1/7.

UI staff dùng `/sales/order-proposals`; khách dùng `/account/order-proposals`. Các bản gửi và phản hồi hiển thị theo phiên bản. Sale tiếp tục dùng các URL chi tiết đơn, bộ lọc và Back context hiện có. Dashboard Sale không dùng endpoint tổng hợp thu chi hoặc số tài khoản toàn hệ thống.

## Tương thích

Thay thế phần bỏ Sale trong ADR-035/036 đối với vai trò mới; các quyết định xóa dữ liệu cũ và nghỉ ID 2/4/5 còn hiệu lực. Use case hiện có bốn nhóm tác nhân: quản trị, Sale, thợ chụp và khách hàng. Chưa thêm CRM, hoa hồng/KPI, giảm giá mới hoặc cấp tài khoản khách bởi Sale. Không thay đổi MongoDB đang tắt, provider Test, email đang tắt, BullMQ/Redis hoặc workflow xác nhận thanh toán.

## Kiểm chứng

Các ca tích hợp SQL ở `backend/tests/mysql-sale.cjs` dùng database tạm riêng; kiểm tra role/session, chặn tài chính, quyền khách, phiên bản, thay giá, xác nhận đồng thời và checkout ba dịch vụ. Kiểm tra UI gồm luồng Sale soạn → khách xác nhận, menu và desktop/mobile. Xem `tasks/sale-role/todo.md` cho kết quả triển khai thực tế.
