# ADR-050: Email duyệt yêu cầu và bàn giao ảnh trên MySQL

Ngày: 2026-12-04. Trạng thái: Đã triển khai mã nguồn; email thật vẫn tắt.

Giữ Resend theo yêu cầu người dùng. Gửi thông báo cho chủ đơn khi studio duyệt yêu cầu kỉ yếu (cả tư vấn và duyệt gói có giữ lịch tạm), và khi thợ công bố một phiên bản bàn giao ảnh concept/kỉ yếu thành công. Các thao tác đồng bộ Drive, tải ảnh nháp, bắt đầu hậu kỳ và nghiệm thu không phát sinh email bàn giao. Concept và thuê trang phục hiện không có bước duyệt yêu cầu thủ công; giữ nguyên luồng đặt cọc/xác nhận, không thêm bước hoặc coi báo giá là duyệt.

MySQL trước đây giữ outbox nguồn nhưng chưa xử lý email. Bổ sung processor SQL, queue `email` trong BullMQ và quét legacy theo mode barrier/namespace database hiện có. Ghi outbox trong cùng transaction nghiệp vụ; rollback, gọi lại cùng command hoặc cùng phiên bản không sinh thư trùng. Key Resend, payload và first-attempt được giữ nguyên trong các lần thử; tối đa 10 lần, cửa sổ 23 giờ. Kết quả gửi không xác định chuyển `delivery_unknown`, không tự reset ngân sách. Chỉ xử lý payload SQL schemaVersion 2 gắn đúng fingerprint, không tự phát lại email Mongo đã nhập.

Chỉ gửi đến email đã xác minh của tài khoản chủ đơn còn hoạt động. Kiểm tra lại người nhận, quyền sở hữu, tình trạng duyệt/đơn và phiên bản bàn giao ngay trước dispatch. Bỏ qua email cũ nếu phiên bản đã thay, đơn đã hủy hoặc lời mời cọc đã hết hiệu lực. Mỗi lần giao lại một phiên bản mới có email riêng. Thư dẫn về trang đơn/bàn giao phải đăng nhập; không đính kèm ảnh, token album hoặc link Drive riêng tư. Dữ liệu hiển thị được escape HTML.

Nối lại `/auth/email/request` của MySQL với kiểm tra email, tài khoản khách, giới hạn 60 giây/lần và 10 lần/ngày. Link xác minh một giờ, chỉ dùng một lần và chỉ tài khoản yêu cầu được xác nhận. Email xác minh được ghi cùng transaction cập nhật địa chỉ; thay đổi địa chỉ làm mất xác minh cũ. Không gửi thông báo nghiệp vụ đến địa chỉ chưa xác minh và không tự gửi bù lịch sử khi bật email.

Migration cộng thêm `004-service-email.sql` mở rộng CHECK của `email_outbox.kind`, không sửa baseline 001/002 đã có checksum và không thay dữ liệu lịch sử. Công cụ `node ops/mysql-email.cjs` kiểm tra chỉ đọc; `--apply --fingerprint=...` cập nhật đúng server/database đã chọn, có receipt/checksum và có thể gọi lại. Không tự chạy DDL khi API/worker khởi động.

Giữ nguyên `backend/.env`: `DB_ENGINE=mysql`, `EMAIL_ENABLED=false` và cấu hình provider/Redis đang dùng. Khi người dùng quyết định bật gửi thật, cần xác minh tên miền Resend, đặt `EMAIL_FROM` của tên miền đó, `EMAIL_PUBLIC_URL` đúng website, `EMAIL_MODE=resend`, cấu hình khóa hiện có và bật `EMAIL_ENABLED`. Chế độ Resend bị chặn trên DB test; provider Test trên DB MySQL chính vẫn cần fingerprint/opt-in đã chốt. API và worker cần build/khởi động lại cùng cấu hình. Đây chưa phải xác nhận gửi thành công trên Resend thật.

Kiểm tra: `mysql-yearbook.cjs` bao phủ hai cách duyệt, bàn giao/revision, rollback/dedupe, retry/cửa sổ gốc, email thay đổi và xác minh đúng chủ tài khoản. `mysql-albums.cjs` bao phủ giao ảnh concept bằng tài khoản thợ, command replay, quyền truy cập và worker BullMQ thật trên MySQL/Redis cô lập với provider test.
