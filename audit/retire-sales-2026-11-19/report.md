# Bỏ Sale và CTV sale — 19/11/2026

Người dùng đã chốt bỏ cả hai role và yêu cầu xóa ba tài khoản seed cùng dữ liệu liên quan. Đã triển khai trên frontend/backend và dọn local `studio_db`.

## Kết quả

- Role còn lại: Superadmin (0), Admin (1), Thợ chụp ảnh (3), Kế toán (5), Khách hàng (6). Giữ trống ID 2/4, không tự nâng quyền tài khoản.
- API từ chối đăng nhập/phiên cũ không còn role hoạt động, tạo tài khoản hoặc đăng ký với 2/4, và duyệt yêu cầu cũ để tái tạo role đã bỏ.
- Form đăng ký nhân sự chỉ có Thợ chụp ảnh và Kế toán. Form quản lý tài khoản có năm role còn lại, không chọn sẵn quyền nội bộ.
- Lịch dùng nhãn “Người phụ trách”, lấy quản trị đang hoạt động qua `/api/users/coordinators`. API kiểm tra lại người được chỉ định. Các danh mục, công việc của thợ, quyền kế toán, snapshot và điều kiện thanh toán được giữ nguyên.
- Các script seed/scenario/smoke dùng quản trị thay Sale, không tạo lại ba tài khoản đã xóa.

## Dữ liệu đã xóa

| Collection | Bản ghi |
| --- | ---: |
| users | 3 |
| customers | 20 |
| students | 802 |
| bookings | 20 |
| bookingworkflows | 20 |
| schedules | 17 |
| transactions | 45 |
| feedbacks | 8 |
| **Tổng** | **935** |

Dry-run xác nhận các class ID và booking request ID thuộc bộ seed. Apply bị ràng buộc bởi hash kế hoạch và thực hiện trong một transaction; kiểm tra số lượng đã xóa và ID ngoài danh sách còn nguyên. Giữ các tài khoản khách hàng, người dùng khác, catalog và ảnh dùng chung; không gọi Drive/email/Telegram/payment để xóa hay phát sinh tác vụ bên ngoài.

Giữ marker seed hoàn tất, xóa ID khỏi manifest để việc chạy lặp không tự khôi phục dữ liệu. Quét lại toàn bộ metadata database: không còn tham chiếu tới các ID đã xóa và không còn tài khoản mang role 2/4.

## Kiểm chứng

- **93 kiểm thử frontend:** 85 qua ở bảy bộ; bộ lịch có 8 kiểm thử được chạy riêng và qua sau khi lần chạy chung gặp ENOSPC trước collection. Hai kiểm thử mới kiểm tra form đăng ký và lựa chọn role trong form quản trị.
- **49 kiểm thử backend:** 44 contract/model-double và 5 kiểm thử đơn chụp với database test cô lập. Bao gồm role cũ/phiên cũ, giả mạo role, duyệt yêu cầu cũ và phạm vi thợ có role hỗn hợp. Hai kiểm thử retirement được chạy lại sau chỉnh validation cuối và tiếp tục qua.
- **3 kiểm thử unit seed availability** qua. Bài integration riêng của seed availability cần MongoDB ở `127.0.0.1:27029`; lần thử không kết nối được vì dịch vụ đó đang tắt. Chưa xác minh bài integration này; không chuyển bài đó sang `studio_db`.
- TypeScript backend và production build frontend qua. Đã phát sinh backend dist với role mới và route coordinators. ESLint trên các tệp frontend liên quan không có lỗi; còn một cảnh báo dependency useEffect có sẵn ở SchedulesPage.
- Browser thật trên main app: form tài khoản không có Sale/CTV, form đăng ký chỉ còn hai lựa chọn, endpoint coordinators trả đúng hai quản trị đang hoạt động; token ba tài khoản đã xóa đều nhận 401. Không lỗi JavaScript hay request thay đổi dữ liệu trong lượt kiểm tra này.
- Các script ops đã chỉnh đều qua `node --check`. Diff không có lỗi whitespace.

Bằng chứng: [kế hoạch](cleanup-plan.json), [transaction đã áp dụng](cleanup-result.json), [xác minh database/API/browser](verification.json), [kiểm thử backend](backend-final-tests.log), [kiểm thử scope đơn chụp](shoot-orders-tests.log), [kiểm thử frontend](frontend-tests.log), [bộ lịch chạy lại](frontend-schedules-tests.log).

Ảnh giao diện: [form quản lý tài khoản](users-1440.jpg), [đăng ký nhân sự](register-390.jpg). Quyết định và quy tắc cho các lần thay đổi sau được lưu tại `docs/decisions/035-retire-sales-roles.md` và `AGENTS.md`.
