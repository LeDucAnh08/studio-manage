# ADR-051: Email chốt lịch và thay đổi/hủy có hiệu lực

Ngày: 2026-12-04. Trạng thái: Đã triển khai mã nguồn; email thật vẫn tắt.

Mở rộng ADR-050 theo yêu cầu người dùng: thông báo cho chủ đơn khi lịch chụp concept/kỉ yếu được chốt chính thức, và khi thay đổi hoặc hủy đã được áp dụng. Giữ các bước đồng ý báo giá/thay đổi, quyền theo vai trò, kiểm tra tài nguyên và điều kiện tài chính hiện có. Không coi giữ chỗ, nhận cọc một phần, yêu cầu hoặc đề xuất chưa được đồng ý là lịch/thay đổi đã có hiệu lực.

Chốt lịch kỉ yếu nối tại `updateYearbookSchedule`, dùng chung cho xác nhận thủ công và đủ cọc qua SePay. Chốt lịch concept nối khi `saveConceptOrder` lưu chuyển từ chờ cọc sang xác nhận sau khi tạo lịch thành công. Một thông báo chốt lịch cho mỗi đơn; đổi lịch sau đó gửi loại thông báo thay đổi. Email ghi ngày/giờ Việt Nam, địa điểm và ekip đang có trong lịch, tên đầy đủ hoặc username làm fallback.

Thay đổi kỉ yếu gửi sau `change.accept` đã cập nhật lịch/báo giá và đánh dấu `applied`; thay ekip của lịch đã chốt cũng gửi khi danh sách/phân vai thực sự đổi. Concept gửi sau đổi lịch thành công. Thuê trang phục gửi sau gia hạn được chấp nhận trong luồng còn hỗ trợ; các đơn tự động vẫn giữ nguyên hạn chế đổi/gia hạn. Không bổ sung bước duyệt hoặc lối vượt các gate đang có.

Hủy kỉ yếu theo thỏa thuận, tự hủy/hủy ngoại lệ concept, rút đơn/hủy do không thể giao/hủy theo thỏa thuận thuê đều gửi khi trạng thái đã lưu. Hết hạn cọc phát sinh thông báo hết hạn/hủy theo đúng trạng thái thực tế, chỉ một lần cho lần chuyển trạng thái đó. Không diễn đạt khoản cần hoàn là khoản đã hoàn; email dẫn về đơn để xem nghĩa vụ tài chính hiện hành.

Các loại `schedule_confirmed`, `order_changed`, `order_cancelled` ghi cùng transaction nghiệp vụ vào outbox SQL hiện có, xử lý qua cùng BullMQ/worker, verified-owner gate, lease, retry/key/cửa sổ gốc. Chống trùng bằng danh tính sự kiện, không bằng nội dung email. Lịch/thay đổi có fingerprint của dữ liệu đã hiệu lực: thư chưa gửi được bỏ qua nếu lịch/ekip/bản thay đổi đã khác hoặc đơn bị hủy. Thư hủy/hết hạn kiểm tra lại đúng trạng thái, không gửi khi đơn đã được phục hồi. Các thay đổi đang đề xuất không vô hiệu hóa lịch cũ còn hiệu lực. Nội dung được escape HTML và link yêu cầu đăng nhập.

Migration cộng thêm `005-order-state-email.sql` mở rộng CHECK, giữ nguyên checksum migration 004 đã áp dụng. `upgradeEmailSchema`/`ops/mysql-email.cjs` chạy tiếp từng migration chưa có receipt; không tự DDL khi API/worker khởi động. Giữ nguyên `backend/.env`, `EMAIL_ENABLED=false`, MySQL/SePay/Redis/BullMQ đã chọn; chưa gửi Resend thật và không gửi bù lịch sử.

Kiểm tra: `mysql-yearbook.cjs` xác nhận thủ công/đủ cọc, thay đổi/hủy phải chờ đồng ý, quyền chủ đơn, replay, snapshot bị thay thế và rollback. `mysql-service-orders.cjs` xác nhận concept/kỉ yếu qua SePay, một phần/đủ cọc, webhook replay, lỗi tài nguyên không gửi, đổi lịch/hủy concept, gia hạn/hủy thuê và địa chỉ chưa xác minh. `mysql-albums.cjs` giữ hồi quy email bàn giao và worker BullMQ thật trên DB/Redis cô lập.

Kết quả: 32/32 kiểm thử liên quan đạt, build và kiểm tra định dạng mã đạt. Đã áp dụng migration 005 trên fingerprint Railway hiện hành bằng công cụ có đối chiếu target; trước/sau giữ nguyên 3 hàng email, 49 đơn và 45 khoản thanh toán. `EMAIL_ENABLED=false`, chưa gửi email thật hoặc bật lại MongoDB.
