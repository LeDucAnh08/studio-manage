# Nghiệm thu sửa nghiệp vụ in ảnh MySQL — 2026-12-05

## Thay đổi

- Đặt hộ dùng users.role_id=6/is_active=1, khóa tài khoản khách và kiểm tra lại actor trong transaction. Giữ API/DTO và retry checkout.
- Ba đường hoàn lượt (status/cancel/expiry) dùng cùng quy tắc đọc lịch sử sản xuất. Đã từng printing/framing/packing/shipping/delivered/completed thì không trả lượt, kể cả đi vòng qua issue/received. Hủy trước sản xuất trả đúng một lần dưới khóa transaction. Lịch sử đứt đoạn/thiếu hoặc số dư không khớp trả 409 và rollback.
- Context/quote/create dùng printGift trong snapshot; không fallback catalog. Snapshot mới ghi enabled=false nếu không có quà; entitlement cũ được giữ.
- Lỗi schema phát hiện khi chạy context kỉ yếu: quotes.total_required không tồn tại. Đã thay bằng helper yearbookQuote dùng báo giá hiện hành và tổng quote_lines, cần thiết để kiểm chứng cùng luồng.
- Đăng ký test:mysql:print và đưa suite vào test:mysql.

## Bằng chứng

- Backend npm run build: đạt.
- Test MySQL mới: 6/6 đạt, gồm API đặt hộ/retry/quyền, lịch sử sản xuất, hủy đồng thời, rollback thiếu lịch sử, expiry đồng thời, context → quote → create → retry với album concept/yearbook. Mỗi dịch vụ kiểm tra snapshot thiếu/null/disabled/enabled khác catalog và giữ entitlement cũ. Dùng ảnh JPEG fixture thật, không gọi Drive hay provider.
- MySQL Sale/yearbook/service-orders: 22/22 đạt, không skip.
- Backend print-orders.cjs: 5/5 đạt.
- Frontend PrintOrders.test.tsx: 4/4 đạt (component tests với API mock).
- Build, định dạng các file đã sửa và git diff --check: đạt.
- Đối chứng module printOrders gốc từ Git qua preloader trong bộ nhớ (không ghi đè source): test bắt lỗi bảng user_roles, hoàn lượt sau sản xuất, thiếu lịch sử và cột total_required. Kiểm tra riêng concept để xác nhận fallback catalog không bị lỗi schema kỉ yếu che khuất.

## Môi trường và giới hạn

Đã cài dependency theo yarn.lock bằng frozen-lockfile. Khởi tạo instance MySQL test riêng loopback 3307 bằng công cụ dự án; các suite tạo database studio_mysql_test_<random> và xóa đúng database của mình sau test. Backend .env, Railway, email/provider/queue chính không bị chỉnh; không bật MongoDB.

Chưa chạy trình duyệt thật nối API MySQL test; component UI test và API integration đã đạt. Chưa kiểm kê hay sửa dữ liệu lịch sử trên Railway; đơn thiếu lịch sử cần đối soát trước hoàn lượt. Không migration schema, không thu hồi quyền lợi cũ, không commit/push hoặc restart ứng dụng chính.
