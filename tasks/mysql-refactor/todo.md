# Tiến độ refactor MySQL

- [x] Nền connection/TLS, SQL unit, transaction, ID/DTO; runner fresh/upgrade baseline có checksum/checkpoint, đối chiếu từng trường và JSON.
- [x] Audit schema gap với model nguồn; 002 và toàn bộ snapshot đã diễn tập/đối chiếu trên MySQL Railway 8.4/case=0.
- [x] Đăng nhập/tài khoản SQL, một role; admin tạo thợ, UI bỏ account request và redirect staff-register.
- [x] API danh mục/kho/gói kỉ yếu và concept gộp; UI sửa giá/thời lượng/số người/ảnh/trang phục inline khi SQL bật capability.
- [x] Lớp/roster/intake snapshot/history và ID ngữ cảnh; member retry không trùng và roster rỗng không fallback.
- [x] API đơn kỉ yếu, gates, xác nhận tài nguyên, delivery/revision và hết hạn/cọc dở.
- [x] API concept, ba ngày lịch Việt Nam, studio chung và giữ nguyên hold đã nhận.
- [x] API thuê, advance 30%, QR/balance, giao trả, cleaning và legacy security deposit.
- [x] SePay raw webhook, receipts/conflicts, payment+finance atomic và API báo cáo SQL; test nhận cọc từng phần/đủ/cùng receipt.
- [x] Album/ảnh, selection rounds, private upload, immutable delivery, Drive transport, feedback/revision và UUID aliases.
- [x] Portfolio owner/admin moderation và private media; pending bất biến, draft mới sống qua approval, replay/concurrent review.
- [x] API/worker chọn DB_ENGINE; BullMQ namespace theo server UUID/database, worker ownership/stop/heartbeat; outbox nguồn giữ nguyên và email tắt.
- [x] BullMQ thật trên Redis 6386, full worker process heartbeat/shutdown, durable operation commit cùng snapshot và kiểm quyền lúc commit.
- [x] Migrator snapshot/preflight/load/field verification và rehearsal local: 29 users, 19 orders, 31 students, 70 Drive photos + 1 upload, 11 requests, 6 payments/6 finance khớp 2.094.000đ.
- [x] Browser smoke Chrome/profile riêng với SQL thật: login, submit/pending, newer draft, admin approve đúng snapshot và lưu giá concept. Screenshots trong `.workflow-tools/mysql-ui-smoke`.
- [x] Maintenance chặn API, raw signed webhook fsync journal; test integrity/target pin và replay đúng một lần. API drain journal trước mở listener.
- [x] Manifest xác minh 2 file bàn giao; người dùng duyệt giữ đúng 15 tham chiếu gallery thiếu ngày 2026-12-02. Allowlist riêng tư ghim nguồn và đường dẫn, file thiếu mới/đổi checksum vẫn chặn.
- [x] Backend SQL 38/38, frontend 585/585, build/check; Chrome fixture SQL có ghi nghiệp vụ, Railway có 66 API/guard/ảnh và 8 màn hình dữ liệu thật đạt. Sửa DECIMAL, batch roster/size và phạm vi quyền customer/workflow có regression test.
- [x] Source freeze/capture/đối chiếu, rehearsal 8.4, import transaction và verify sau commit; journal replay, worker start/stop/heartbeat; tắt maintenance và kiểm tra lại cổng chính/tunnel HTTPS.

Đã cutover và mở ghi: API MySQL local 5002, frontend 4001, BullMQ worker và Redis 6385 hoạt động. Health 200, unsigned webhook 401; cổng kiểm chứng đã đóng. Xem [nghiệm thu](../../docs/database/mysql-cutover-report.md) để biết bằng chứng và giới hạn hiệu năng của một số API danh sách.

Theo yêu cầu ngày 2026-12-02, mọi biến MySQL đã gộp vào `backend/.env`, xóa file riêng `backend/.env.mysql`; công cụ đọc chung `.env`. Railway 8.4.13/case=0 đã nạp và verify 29 user/19 order/31 student/6 payment, tổng nhận 2.094.000đ khớp finance. `DB_ENGINE=mysql`, maintenance và cờ cho phép load khi freeze đều tắt; giữ nguyên MONGO_URI/JWT/provider/Redis, email vẫn tắt và SePay vẫn Test. Không tự đổi ngược sang Mongo sau khi MySQL nhận ghi.

`001` giữ đúng SHA256 đã chốt. Snapshot, quyết định 8 category `created_by=NULL`, báo cáo diễn tập và file manifests giữ riêng trong `.workflow-tools/mysql-refactor`. Lệnh và rollback theo `docs/database/mysql-cutover.md`.
