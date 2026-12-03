# Refactor MySQL đã được duyệt

Nguồn: thiết kế ADR-046 và docs/database/refactor-notes.md. Triển khai trên nhánh codex/mysql-refactor của root/backend/frontend; không ghi đè kế hoạch BullMQ hiện có.

## Quyết định

- Chuyển dữ liệu từ Atlas studio_db sang MySQL Railway railway; API/frontend/worker/Redis giữ local.
- Giữ luồng, URL, DTO, ID cũ, JWT, snapshot, file/Drive, quyền và idempotency; bản ghi mới dùng BIGINT dạng chuỗi.
- Một role 0/1/3/6 mỗi user; admin tạo thợ; không account request, season hoặc studio settings.
- Giữ 4 concept: Chân dung Tự nhiên 900000, Khoảnh khắc sum vầy 2190000, Hẹn hò tại studio 1690000 và Áo dài Thanh lịch 1290000. Đơn cũ giữ snapshot; draft gói ngừng phải xác nhận lại.
- Portfolio sửa mới cần admin duyệt, public cũ giữ legacy_published; pending và draft không đổi public.
- Email tắt, SePay provider Test, BullMQ bật; mô phỏng nội bộ tắt. Test dùng transport giả/DB cô lập.
- Bảo trì ngắn khi cutover; trước mở ghi có thể quay nguồn, sau mở ghi ưu tiên fix/restore MySQL.

## Thứ tự

Nền SQL/ID/transaction → auth/role → danh mục/kho → roster → kỉ yếu → concept → rental → tiền/tài chính → album/delivery → moderation → worker/ops → đối chiếu, diễn tập và cutover.

Mỗi luồng chuyển aggregate I/O sang repository cụ thể, giữ các policy và DTO hiện có. Không xây lớp giả lập Mongoose. DDL baseline 001 đã nạp giữ bất biến; gap nguồn dùng migration tiếp theo. Không tự seed lại, không tắt FK hoặc DROP dữ liệu thật.

## Nghiệm thu

Chạy build/check, test API và UI, MySQL 8.4 có phân biệt hoa thường, concurrency/retry/deadlock và crash/replay. Mapping/thu-hoàn-còn thu/kho/lịch/ảnh/snapshot phải đối chiếu không sai lệch trước đổi cấu hình. Chưa được đánh dấu runtime hoàn tất chỉ vì đã tạo schema.
