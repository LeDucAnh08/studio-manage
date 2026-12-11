# Kế hoạch sửa ba lỗi nghiệp vụ in ảnh MySQL

Ngày 2026-12-05. Trạng thái: đã triển khai và kiểm thử API/MySQL; smoke trình duyệt thật chưa chạy. Xem print-business-fixes-verification.md. Kế hoạch BullMQ đã hoàn tất được giữ nguyên tại archive/bullmq-2026-11-25-plan.md và checklist tương ứng.

## Quyết định

1. Sửa truy vấn đặt hộ trong backend/src/mysql/printOrders.ts: dùng users.role_id=6 AND is_active=1, không JOIN user_roles. Kiểm tra actor trong transaction theo lockActor. Giữ quyền hiện hành, ownership, API/DTO và idempotency; không mở rộng quyền Sale.
2. Hoàn lượt tặng dựa trên lịch sử đã sản xuất, không chỉ trạng thái hiện tại. Ưu tiên lịch sử hiện có: printing/framing/packing/shipping/delivered/completed trong old_status/new_status là bằng chứng đã sản xuất. Dùng chung quy tắc tại PATCH status, POST cancel và expiry. Chuỗi printing → issue → received → cancel cũng không trả lượt. Khóa đơn và entitlement, cập nhật nguyên tử; retry không hoàn hai lần. Đơn cũ thiếu dữ kiện không được tự động hoàn lượt: báo cần kiểm tra. Nếu lịch sử không đủ tin cậy, cập nhật phương án lưu mốc và migration trước triển khai.
3. Giữ entitlement đã cấp. Nếu chưa có entitlement, chỉ lấy printGift từ snapshot đã chốt của đơn yearbook/concept; thiếu/null/disabled nghĩa là không có quà tự động. Bỏ fallback catalog hiện tại; đơn đủ điều kiện vẫn mua in trả phí. Snapshot mới ghi rõ không có quà. GET/quote/create phải nhất quán. Không tự thu hồi hoặc backfill quyền lợi cũ.

## Thứ tự và kiểm chứng

T1 fixture/tái hiện → T2 truy vấn → T3 hoàn lượt → checkpoint P1 → T4 snapshot → T5 hồi quy. Chi tiết trong todo.md.

Thêm backend/tests/mysql-print-orders.cjs theo harness MySQL hiện có, thực thi API và kiểm tra DB sau transaction. Kiểm tra migration in ảnh đã được nạp. Chỉ dùng DB disposable có guard; không chạy fixture trên Railway đang dùng. Drive/SePay dùng giả, không gửi tiền/email thật. Giữ DB_ENGINE=mysql, không bật MongoDB hay thay cấu hình provider/queue.

Lệnh trong backend: npm run build; node --require ./tests/environment.cjs --test tests/mysql-print-orders.cjs; node --require ./tests/environment.cjs --test tests/print-orders.cjs. Khi sửa snapshot/quyền, chạy thêm các test MySQL yearbook/service-orders/sale liên quan. Test print-orders.cjs hiện có chủ yếu dùng Mongo models nên không thay thế test runtime MySQL. Skip do thiếu DB test không được coi là đạt.

Smoke UI trên fixture: đặt hộ, hủy trước/sau sản xuất, xem quyền lợi đơn cũ sau đổi catalog. Không đổi UI nếu hợp đồng API hiện có đủ dùng.

## Rủi ro và nghiệm thu

Lịch sử cũ có thể thiếu; phải xác minh trước khi chọn cách xác định mốc sản xuất. Entitlement đã cấp sai hoặc lượt đã hoàn sai trước bản sửa cần đối soát riêng, không tự sửa số dư lịch sử. Ba lỗi phải có test tái hiện trước sửa và đạt sau sửa; build đạt; không double-release, không thay quyền tài chính, không để catalog làm đổi snapshot. Code và kiểm thử đã hoàn tất theo báo cáo nghiệm thu; không thay dữ liệu DB chính.

