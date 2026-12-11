# Kiểm tra API và luồng nghiệp vụ sau chuyển MySQL

Mục tiêu: xác minh API và thao tác người dùng vẫn đúng khi `DB_ENGINE=mysql`, Mongo đã tắt. Giữ nguyên luồng, quyền, URL/DTO và snapshot; sửa lỗi phát hiện rồi kiểm tra lại.

- [x] Xác minh cấu hình hiện hành, Mongo local không chạy, API/frontend và worker/Redis MySQL đang hoạt động.
- [x] Chạy mới bộ regression MySQL trên database test cô lập, gồm transaction, concurrency, expiry, SePay, lịch/kho, roster, portfolio, album và worker.
- [x] Chạy mới bộ frontend unit/integration, build và kiểm tra kiểu/lint.
- [x] Đối chiếu API đang chạy với các service frontend: auth/tài khoản, danh mục, lớp/học sinh, lịch, tài chính/báo cáo, ba loại đơn, portfolio, album/ảnh và background jobs.
- [x] Kiểm tra phiên/quyền thực: anonymous, admin, thợ được phân công, khách sở hữu và khác chủ đơn; tài khoản khóa.
- [x] Kiểm tra thao tác ghi qua HTTP trên MySQL cô lập cho các phần chưa có bằng chứng đủ mạnh: CRUD dữ liệu nghiệp vụ và các bước ba dịch vụ.
- [x] Kiểm tra trình duyệt thật: đăng nhập, đặt dịch vụ/checkout, chi tiết đơn ba dịch vụ, lịch/lớp, quản trị và duyệt portfolio; kiểm tra lỗi console/network.
- [x] Xác nhận tiền/cọc/bút toán, tồn kho, phân công và snapshot bàn giao sau thao tác; không tiêu thụ các ca manual test trên Railway để giả lập nhận tiền.
- [x] Sửa lỗi tìm thấy, chạy regression phù hợp và kiểm tra lại runtime.
- [x] Ghi báo cáo kết quả/phạm vi/giới hạn có dẫn chứng, kiểm tra hoàn tất toàn bộ mục trên.

Bằng chứng chạy mới trong `.workflow-tools/mysql-api-verification`; không đưa mật khẩu, token, URI bí mật hoặc báo cáo có dữ liệu cá nhân vào Git. Không khởi động lại Mongo để chạy bộ E2E cũ.

Đã đạt 47/47 SQL, 585/585 frontend và 57/57 API Railway; build/check hai workspace đạt. Chrome đạt 13 nhóm kiểm tra gồm tạo đơn/cọc ba dịch vụ, duyệt portfolio, ba màn hình chi tiết, roster lớp/tên ekip và lịch thợ 42 ngày; không có lỗi runtime/API. Kiểm tra cuối xác nhận MySQL/BullMQ khỏe, Redis PONG, email tắt, SePay sandbox, không còn biến Mongo hoạt động hoặc `.env.mysql`. Kết quả và giới hạn được ghi tại [báo cáo](../../docs/database/mysql-verification-report.md).
