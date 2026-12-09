# Email thông báo trên MySQL

Tham chiếu [ADR-050](decisions/050-service-email-notifications.md) và [ADR-051](decisions/051-order-state-email-notifications.md). Hiện email thật **chưa bật**; `backend/.env` vẫn giữ `EMAIL_ENABLED=false`. Không cần deploy để kiểm thử với provider giả trên DB cô lập.

Sự kiện gửi:

| Thao tác thành công | Người nhận | Nội dung |
| --- | --- | --- |
| Duyệt yêu cầu tư vấn kỉ yếu | Chủ đơn có email đã xác minh | Yêu cầu được duyệt, studio sẽ liên hệ lịch chính thức |
| Duyệt gói kỉ yếu | Chủ đơn có email đã xác minh | Duyệt gói, tiền cọc/hạn giữ chỗ theo snapshot, link đơn |
| Công bố bàn giao ảnh concept/kỉ yếu | Chủ đơn có email đã xác minh | Dịch vụ, phiên bản đã giao, link trang bàn giao cần đăng nhập |
| Chốt lịch concept/kỉ yếu chính thức | Chủ đơn có email đã xác minh | Ngày/giờ Việt Nam, địa điểm, ekip và link đơn; giữ chỗ hoặc thiếu cọc chưa gửi |
| Thay đổi đã có hiệu lực | Chủ đơn có email đã xác minh | Lịch/ekip mới hoặc ngày thuê sau gia hạn đã đồng ý; link đơn xem thỏa thuận |
| Hủy/hết hạn đã lưu thành công | Chủ đơn có email đã xác minh | Nội dung hủy/hết hạn và link đơn xem nghĩa vụ thanh toán/hoàn tiền hiện hành |

Không gửi khi thao tác thất bại/rollback, chỉ upload/sync ảnh nháp, hoặc gọi lại cùng command. Giao bản chỉnh sửa mới tạo một thông báo mới. Người nhận phải xác minh trước khi sự kiện xảy ra; không gửi bù toàn bộ lịch sử. Không đổi luồng thanh toán/xác nhận tự động của concept và thuê trang phục.

Chuẩn bị schema một lần, từ thư mục gốc:

```powershell
node ops/mysql-email.cjs
# Đối chiếu database/fingerprint vừa in, rồi dùng đúng fingerprint đó:
node ops/mysql-email.cjs --apply --fingerprint=<fingerprint>
```

Công cụ mở rộng CHECK của loại email và ghi marker schema 004/005, giữ nguyên hàng email cũ/đơn/thanh toán. Migration có receipt/checksum sẽ được bỏ qua; không sửa lại file migration đã áp dụng. Dữ liệu outbox nguồn Mongo được giữ để đối chiếu; processor mới không tự gửi lại chúng.

Ngày 2026-12-04 đã áp dụng migration 004 và 005 trên đúng fingerprint Railway cấu hình hiện tại: trước/sau giữ nguyên 3 hàng email, 49 đơn và 45 khoản thanh toán; `EMAIL_ENABLED=false`. Build, định dạng mã và 32 kiểm thử liên quan đã qua (14 service-order, 10 yearbook, 8 album), gồm worker BullMQ thật xử lý cả email bàn giao và thay đổi với provider test trên DB/Redis cô lập. Chưa xác minh khả năng nhận thư từ Resend thật.

Khi đã sẵn sàng dùng Resend thật: xác minh domain và DNS ở Resend, cập nhật `EMAIL_FROM`, `EMAIL_PUBLIC_URL`, `EMAIL_MODE=resend`, kiểm tra `RESEND_API_KEY` hiện có rồi bật `EMAIL_ENABLED=true` theo quyết định vận hành. Dùng chung `backend/.env` cho API/worker, build backend và khởi động lại API/worker qua công cụ vận hành hiện có. Giữ fingerprint MySQL, provider Test/opt-in và chế độ BullMQ đã chọn. Không tạo `.env.mysql` hoặc bật MongoDB.

Khách dùng màn hình xác minh email hiện có. `/api/auth/email/request` ghi thư xác minh vào outbox, `/api/auth/email/confirm` yêu cầu đăng nhập đúng tài khoản và token còn hiệu lực. Chưa xác minh/không có email thì không gửi thư nghiệp vụ; thông báo nội bộ vẫn giữ như trước.

Outbox ghi `pending/sending/sent/failed/skipped/delivery_unknown`. Processor giữ payload/key, thử tối đa 10 lần trong 23 giờ kể từ lần dispatch đầu. Không reset `first_attempt_at` hoặc đổi payload/key để phát lại thư chưa rõ kết quả. Kiểm tra nhà cung cấp trước khi xử lý `delivery_unknown`. Lỗi provider không hoàn tác một thao tác duyệt/bàn giao đã commit. Queue Redis chỉ chứa ID/schemaVersion/namespace, không chứa email hoặc token.

Kiểm tra hồi quy (không gửi Resend thật):

```powershell
cd backend
npx tsc --noEmit
node --require ./tests/environment.cjs --test --test-concurrency=1 tests/mysql-yearbook.cjs tests/mysql-albums.cjs
```

Các suite tự tạo/xóa DB MySQL test có tên ngẫu nhiên và dùng Redis test 6386; suite album cần bản backend build mới để kiểm tra worker con.

Kiểm tra bổ sung hai mốc mới: thêm `tests/mysql-service-orders.cjs` vào lệnh trên. Email thay đổi/hủy chỉ được tạo sau khi áp dụng thực sự, các bước `change.request`/`change.propose`/từ chối/rút đề xuất không tạo thư đã có hiệu lực. Thư lịch/thay đổi chưa gửi bị bỏ qua nếu snapshot không còn hiện hành. Không tự áp dụng đổi/hủy hoặc thay đổi các điều kiện đồng ý để gửi email.
