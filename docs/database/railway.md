# Schema MySQL trên Railway

Cập nhật 02/12/2026: đã nâng 002, migrate dữ liệu và chuyển runtime sang MySQL, dùng chung `backend/.env`. Xem [báo cáo nghiệm thu hiện tại](mysql-cutover-report.md). Nội dung dưới đây lưu bằng chứng nạp baseline 001 ngày 01/12/2026.

Đã nạp ngày 01/12/2026 vào database `railway` bằng connection **Studio Railway** trong MySQL Workbench. Đã đối chiếu connection với TCP Proxy người dùng cung cấp và xác nhận database trống trước khi chạy. Không xuất credential khỏi Workbench, không thay cấu hình backend/MongoDB.

Nguồn SQL: [001-initial-schema.sql](mysql/001-initial-schema.sql), SHA-256 `3b7a1bdd3aea025e2be197b0a8bbdba47b1d2d137b1890424b71cb51a1994248`. Script nạp có `USE railway`, dừng khi lỗi, không DROP hoặc tắt khóa ngoại. Tất cả câu lệnh hoàn tất thành công.

| Kiểm tra trên Railway | Kết quả |
|---|---|
| MySQL | 8.4.13 |
| Database | railway |
| Bảng | 57 |
| Khóa ngoại | 102 |
| CHECK được thực thi | 193 |
| Cột sinh / UNIQUE trên cột sinh | 7 / 7 |
| Role | 0, 1, 3, 6 |
| Hàng khóa studio-resources | 1 |
| Tài khoản / đơn hàng | 0 / 0 |

Railway dùng `lower_case_table_names=0`; tên bảng `classYearbook` và `studentYearbook` giữ đúng hoa thường. MySQL local trên Windows dùng `1`, nên khi viết adapter/query cần dùng đúng tên logic trong SQL.

Đây là xác nhận SQL DDL, index và reference data đã được nạp trên MySQL 8.4.13. Chưa chạy bộ kiểm thử transaction nghiệp vụ trên Railway, chưa triển khai adapter MySQL hay migrate dữ liệu MongoDB. Luồng admin duyệt portfolio trong ứng dụng vẫn thuộc checklist [refactor](refactor-notes.md).

Kiểm tra lại bằng SQL chỉ đọc:

```sql
USE `railway`;
SELECT VERSION(), DATABASE();
SELECT COUNT(*) AS tables_count
FROM information_schema.tables WHERE table_schema = DATABASE();
SELECT constraint_type, enforced, COUNT(*) AS total
FROM information_schema.table_constraints
WHERE constraint_schema = DATABASE()
GROUP BY constraint_type, enforced;
SELECT COUNT(*) AS generated_columns
FROM information_schema.columns
WHERE table_schema = DATABASE() AND generation_expression <> '';
SELECT id, name FROM roles ORDER BY id;
```

Không chạy lại script khởi tạo trên DB hiện có; thay đổi schema tiếp theo cần migration riêng. Kết nối quản trị lấy từ connection Workbench/Variables của Railway, không commit password hoặc connection URL có credential.
