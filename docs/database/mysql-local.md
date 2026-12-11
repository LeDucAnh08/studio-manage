# MySQL local cho bước refactor

Đã dựng ngày 01/12/2026 bằng MySQL Community 8.0.43 có sẵn trên Windows. Đây là instance riêng của dự án, dùng schema đã chốt trong [DBML](studio-mysql.dbml) và [thiết kế](mysql-design.md). API hiện tại tiếp tục dùng MongoDB; cấu hình backend, email, SePay và BullMQ không thay đổi. Chưa chuyển dữ liệu nghiệp vụ hoặc triển khai luồng admin duyệt portfolio.

| Thuộc tính | Giá trị |
|---|---|
| Host | `127.0.0.1` |
| Port | `3307` |
| Database | `studio_mysql` |
| User ứng dụng | `studio_app` |
| Password | Xem `.env.mysql.local` ở thư mục gốc; không đưa vào Git |
| SSL | Required; local dùng certificate do MySQL tạo |
| Charset | `utf8mb4` |
| Thời gian | UTC; các rule ngày nghiệp vụ vẫn xử lý theo Việt Nam ở service |

Trong MySQL Workbench tạo Standard TCP/IP connection theo bảng trên, chọn SSL **Require** và lấy password từ file local. `studio_app` chỉ có SELECT/INSERT/UPDATE/DELETE trên `studio_mysql`, không có quyền tạo/xóa bảng hoặc cấp quyền. Credential quản trị nằm ở `.workflow-tools/mysql-local/admin.cnf`, dùng riêng cho schema/tooling. Không dùng tài khoản root cho backend sau refactor.

## Vận hành

Chạy tại thư mục gốc dự án, với Node và bộ MySQL Windows đã cài:

```powershell
yarn mysql:status
yarn mysql:start
yarn mysql:verify
yarn mysql:stop
```

Có thể gọi tương đương `node ops/mysql-local.mjs status|start|stop` và `node ops/verify-mysql-local.mjs`. Instance không tự khởi động cùng Windows; chạy `mysql:start` sau khi khởi động lại máy. Stop dùng SQL SHUTDOWN sau khi kiểm tra đúng datadir, giữ nguyên dữ liệu.

Khởi tạo máy mới hoặc kiểm tra lại cấu hình hiện có:

```powershell
yarn mysql:init
yarn mysql:schema:check
node docs/database/generate-entity-uml.mjs --check
```

Mặc định binaries ở `C:/Program Files/MySQL/MySQL Server 8.0/bin`; nếu khác, đặt `MYSQL_BIN` trước khi chạy. Tool tạo config, datadir, log, certificate, marker và credential trong `.workflow-tools/mysql-local/`, chỉ bind loopback, tắt MySQL X và file import/export. Thư mục và file credential được giới hạn ACL cho tài khoản Windows đang chạy. Không dừng hoặc thay cấu hình dịch vụ `MySQL80` ở cổng 3306.

`init` có thể chạy lại sau khi hoàn tất để kiểm tra. Nếu database đã tồn tại mà thiếu marker hoàn tất, tool dừng để đối chiếu, không tự DROP hoặc ghi đè. Nếu SQL nguồn thay đổi sau khi đã nạp, cần migration được kiểm tra riêng; `init` không tự sửa database hiện có.

## Schema và kiểm chứng

- [001-initial-schema.sql](mysql/001-initial-schema.sql) tạo đủ **57 bảng, 102 FK, 193 CHECK và 7 generated unique columns**, bao gồm nhóm kỹ thuật đã loại khỏi UML. Nạp vào DB rỗng được chọn rõ; không tắt FK. Tạo tất cả bảng rồi thêm FK để xử lý vòng tham chiếu portfolio.
- [Generator](generate-mysql-schema.mjs) đọc DBML qua [reader dùng chung với UML](read-dbml.mjs), bổ sung CHECK/generated unique ở mục 7 của thiết kế. Chạy generator khi chuẩn bị bản SQL mới; `--check` phát hiện file SQL lỗi thời.
- Chỉ tạo bốn role 0/1/3/6 và hàng khóa `studio-resources`. Không tạo account, order, marker seed hoặc bản runtime BullMQ; không nhập MongoDB.
- Kiểm thử trên MySQL thật gồm FK sai lớp/sai đơn, role nghỉ dùng, tồn kho âm, payment/receipt trùng, metadata duyệt, một draft/pending, lịch sử nhiều bản approved, con trỏ công khai khác profile, unique current quote, XOR bàn giao, quyền DML và TLS. Fixture chạy trong transaction và rollback cả khi truy vấn bị từ chối; không giữ account/order thử nghiệm. AUTO_INCREMENT có thể có khoảng trống sau rollback.
- Windows `lower_case_table_names=1` lưu tên vật lý `classyearbook`/`studentyearbook`. Các câu SQL dùng tên logic đã chốt `classYearbook`/`studentYearbook`; so khớp tên bảng không phân biệt hoa thường trên instance này. SQL đã được nạp và đối chiếu cấu trúc trên [Railway MySQL 8.4.13](railway.md); kiểm thử transaction/nghiệp vụ trên cloud vẫn cần thực hiện trước khi chuyển ứng dụng.
- Username dùng `utf8mb4_0900_bin` cho schema trống để không gộp hoa thường/dấu. Key/token/reference/Drive ID cũng dùng binary collation. Trước khi migrate phải kiểm tra lại dữ liệu và semantics đăng nhập hiện tại theo thiết kế; email chưa unique.

Các luật chéo dòng như admin mới được duyệt, snapshot bất biến, đúng một subtype, tồn kho khả dụng, chồng lịch, cùng album/phiên bản và tối thiểu 3 ngày lịch phải được triển khai tại service/transaction. SQL này chưa làm ứng dụng hỗ trợ MySQL. Xem [refactor-notes.md](refactor-notes.md) cho công việc còn lại.

## Dữ liệu local

Datadir không nằm trong Git. `stop` không xóa dữ liệu, tool không cung cấp lệnh reset. Sao lưu bằng công cụ MySQL với credential quản trị local trước khi tự thay đổi schema/datadir. SQL được commit là cấu trúc ban đầu và reference data, không phải bản backup dữ liệu phát sinh.
