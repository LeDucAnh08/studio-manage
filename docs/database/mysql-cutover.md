# Chuyển ứng dụng sang MySQL

Mã SQL nằm tại `backend/src/mysql`; entry API/worker chọn bằng `DB_ENGINE`. Mặc định khi chưa đặt biến này là Mongo; chỉ đổi trong cutover đã xác minh. Cấu hình ứng dụng và công cụ migration dùng chung `backend/.env` theo yêu cầu ngày 2026-12-02; không còn file `backend/.env.mysql`.

Trạng thái hiện tại sau cutover: `DB_ENGINE=mysql`, các biến Mongo được giữ dưới dạng comment và instance Mongo Windows 27020 đã dừng theo yêu cầu người dùng. Các bước capture/chuyển nguồn bên dưới là runbook lịch sử; không khởi động lại Mongo hoặc bật cấu hình nguồn để chạy kiểm tra MySQL. Kết quả kiểm tra mới: [báo cáo kiểm chứng](mysql-verification-report.md).

## Cấu hình và kiểm tra đích

Điền các biến `MYSQL_*` trong `backend/.env` theo `.env.example`. File này bị Git bỏ qua. Việc thêm thông tin kết nối không tự đổi database: `DB_ENGINE` quyết định runtime. Đích đã thống nhất là `reseau.proxy.rlwy.net:28138/railway`. Dùng TLS có xác minh chứng chỉ; điền CA PEM vào `MYSQL_SSL_CA` nếu server dùng CA riêng. Không tắt `rejectUnauthorized` để vượt lỗi chứng chỉ.

```powershell
node ops/mysql-target.cjs inspect
```

Kết quả chỉ có phiên bản, chế độ phân biệt tên bảng, số lượng, fingerprint và trạng thái TLS. Ghi nhận fingerprint của đúng server/database. Nghiệm thu đích yêu cầu MySQL 8.4 và `lower_case_table_names=0`.

## Snapshot và diễn tập

```powershell
node ops/mysql-migration.cjs snapshot
node ops/mysql-migration.cjs preflight <snapshot-file>
node ops/mysql-migration.cjs files <snapshot-file>
node ops/mysql-migration.cjs verify-files <snapshot-file>
node ops/mysql-migration.cjs rehearse <snapshot-file>
node ops/mysql-target.cjs rehearse <snapshot-file>
```

Snapshot Extended JSON, SHA256, quyết định migration và báo cáo nằm trong `.workflow-tools/mysql-refactor`, không đưa vào Git. Quyết định cho đúng 8 danh mục có người tạo đã bị xóa là `created_by = NULL`; ID nguồn vẫn trong snapshot/báo cáo. Nếu có orphan mới, preflight dừng thay vì tự gán admin.

Nếu snapshot chụp sau khi dừng nguồn có cùng fingerprint và toàn bộ `collections` giống hệt bản đã diễn tập (chỉ thời gian capture khác), có thể chốt đúng file đã diễn tập và lưu báo cáo hash đối chiếu với bản capture cuối. Khác bất kỳ dữ liệu nguồn nào thì phải diễn tập lại. Không sửa SHA hay báo cáo nghiệm thu để bỏ qua dữ liệu thay đổi.

Diễn tập tạo đúng một database `studio_mysql_test_<16hex>`, nạp 001+002, giữ FK/CHECK bật và đối chiếu từng trường, JSON snapshot, alias, số lượng, payment/finance. Cuối cùng chỉ xóa database thử nghiệm đã tạo. Chạy trên local và Railway; diễn tập Railway không ghi business data vào `railway`.

Manifest file giữ checksum ảnh bàn giao, thumbnail, media portfolio và gallery upload. Các URL ngoài được giữ tham chiếu, không tự tải. Snapshot hiện có 2 file bàn giao còn nguyên và 15 file gallery gói kỉ yếu đã thiếu tại nguồn; đã tìm trong hai workspace nhưng chưa thấy. Ngày 2026-12-02, người dùng chọn giữ nguyên tham chiếu của đúng 15 ảnh này và ghi nhận thiếu trong báo cáo. Quyết định riêng tư ghim source fingerprint và danh sách đường dẫn; `verify-files`/`load` chỉ miễn chặn đúng các file đã duyệt. Mọi file thiếu mới hoặc file còn tồn tại bị đổi checksum vẫn chặn migration.

Baseline `001-initial-schema.sql` giữ nguyên SHA256 `3b7a1bdd3aea025e2be197b0a8bbdba47b1d2d137b1890424b71cb51a1994248`. Bổ sung nằm ở 002. Khi đích đang đúng baseline rỗng:

```powershell
node ops/mysql-target.cjs upgrade <target-fingerprint>
```

002 lưu checksum/trạng thái trong `seed_markers`. Nếu DDL bị gián đoạn, công cụ dừng và giữ checkpoint để kiểm tra schema, không tự DROP hoặc chạy lại mù. Schema sau 002: 57 bảng, 103 FK, 196 CHECK, 7 generated columns.

## Bảo trì và nạp dữ liệu cuối

1. Xác nhận build/check, SQL tests, browser smoke và diễn tập MySQL 8.4 đạt. Sao lưu cấu hình Mongo và giữ snapshot; không xóa Atlas.
2. Dừng worker Mongo qua `node ops/background-jobs.cjs stop`, kiểm tra ACK dừng. Dừng API Mongo trước khi lấy snapshot cuối để đóng mọi nguồn ghi của ứng dụng.
3. Chuyển cấu hình API sang đúng MySQL với `DB_ENGINE=mysql`, các `MYSQL_*` đã kiểm tra và `MYSQL_PRIMARY_FINGERPRINT=<fingerprint>`. Giữ JWT secret, provider key, Redis, đường dẫn media và Drive. Giữ `EMAIL_ENABLED=false`, `BACKGROUND_JOBS_MODE=bullmq`, SePay provider Test/sandbox, `SEPAY_TEST_ON_MAIN_DB=true`; đặt thêm `SEPAY_TEST_ON_MYSQL=<fingerprint>`. Không bật mô phỏng thanh toán nội bộ. Giữ `MONGO_URI` để rollback trước mở ghi.
4. Đặt `MYSQL_MAINTENANCE_MODE=true`, khởi động API ở cổng hiện có. API chỉ mở health và webhook SePay; các API khác trả 503 để giữ draft. Webhook kiểm chữ ký và fsync vào journal riêng trước ACK; chưa ghi business data. Runtime BullMQ chưa tự tạo trước import.
5. Capture snapshot cuối từ Atlas, preflight và diễn tập lại đúng snapshot đó trên Railway. Trong `backend/.env`, đặt `MYSQL_MIGRATION_WRITES_FROZEN=true` và `MYSQL_MIGRATION_SNAPSHOT_SHA256=<SHA256 cuối>` sau khi nguồn đã ngừng ghi.

```powershell
node ops/mysql-target.cjs load <final-snapshot-file> <target-fingerprint>
node ops/mysql-target.cjs verify <final-snapshot-file>
node ops/mysql-sepay-journal.cjs
```

Import chỉ nhận đích rỗng, đúng fingerprint và có diễn tập 8.4 cho đúng snapshot. Business rows, alias và import receipt commit cùng transaction. Nếu mất kết nối lúc commit, kiểm tra receipt và chạy verify; không xóa/nạp lại theo suy đoán. Verify từng trường thực hiện trước replay webhook vì replay tạo thay đổi nghiệp vụ mới có chủ đích.

6. Kiểm tra journal đã xử lý, số tiền/receipt mới và các giao dịch cần đối soát. Khởi động worker SQL, kiểm tra heartbeat và namespace MySQL riêng. `node ops/background-jobs.cjs start|stop|status` tự dùng điều khiển SQL khi `.env` đã chọn MySQL; `redis-start` vẫn điều khiển Redis local hiện có. Worker không đọc queue Mongo cũ và không phát lại email khi đang tắt.
7. Đổi `MYSQL_MAINTENANCE_MODE=false` và `MYSQL_MIGRATION_WRITES_FROZEN=false`, khởi động lại API/worker để cùng cấu hình. API kiểm import receipt và replay tiếp journal trước khi mở listener, gồm webhook tới sau lần replay thủ công. Kiểm tra đăng nhập JWT cũ, danh mục, ba loại đơn, lịch/kho, thanh toán, album, intake link và duyệt portfolio. Chỉ sau bước này mới ghi nhận cutover hoàn tất.

## Kiểm thử

```powershell
yarn workspace studio-management-backend run build
yarn workspace studio-management-backend run check
node ops/background-jobs.cjs redis-start --test
yarn workspace studio-management-backend run test:mysql
yarn workspace studio-management-frontend run check
yarn workspace studio-management-frontend run test --maxWorkers=2 --minWorkers=1
node ops/mysql-ui-smoke.cjs
```

SQL tests dùng MySQL project 3307 và Redis test 6386, schema ngẫu nhiên, provider giả; browser smoke dùng Chrome headless/profile mới, Vite 4017 và tài khoản fixture. Không gửi email hoặc gọi provider thật. Ảnh kiểm tra ở `.workflow-tools/mysql-ui-smoke`.

Trước mở ghi có thể dừng SQL rồi khôi phục cấu hình/API/worker Mongo, giữ journal chưa replay để đối soát đúng một lần. Sau khi MySQL đã nhận ghi mới, không tự quay Mongo vì sẽ tách dữ liệu; ưu tiên sửa hoặc restore MySQL và đối soát các ghi mới.
