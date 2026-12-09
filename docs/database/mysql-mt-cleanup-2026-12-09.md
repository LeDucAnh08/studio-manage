# Xóa dữ liệu manual test [MT] — 09/12/2026

Người dùng yêu cầu xóa toàn bộ dữ liệu có nhãn `[MT]`. Công cụ `ops/cleanup-mysql-manual.cjs` đọc cấu hình MySQL hiện có, xác minh fingerprint, sao lưu riêng tư và lập kế hoạch theo seed marker, ID gốc và quan hệ khóa ngoại. Không dùng thao tác xóa theo chuỗi ký tự trên toàn database.

Đã commit một transaction xóa **784 bản ghi**: 30 đơn thử (9 kỉ yếu, 10 concept, 11 thuê), 8 tài khoản thử, 3 trang phục thử, 6 lớp thử và các khoản thu/bút toán, lịch, roster, portfolio, album, ảnh, bàn giao cùng dữ liệu phụ thuộc của bộ seed.

Các hồ sơ ngoài bộ seed được giữ lại. Bốn portfolio có ảnh minh họa `[MT]` quay về đúng public revision trước seed. Các số đo seed trên một học sinh được phục hồi từ snapshot migration đã xác minh checksum; roster/lịch sử và khoản cọc minh họa bổ sung vào đơn cũ được gỡ riêng. Một đơn concept không mang nhãn `[MT]` đã hết hạn, không có khoản thu hoặc lịch xác nhận được giữ nguyên; chỉ xóa liên kết phân công tới thợ thử sắp bị xóa. Không tự xóa đơn này hoặc chọn thợ thay thế.

Sau cleanup còn 21 đơn ngoài bộ `[MT]`, 29 tài khoản và 26 trang phục. Sáu khoản thu và sáu bút toán ngoài phạm vi được giữ nguyên. Các catalog dùng chung, gallery được vá từ ảnh minh họa có sẵn, snapshot migration, receipt import, cấu hình MySQL/SePay/BullMQ và `EMAIL_ENABLED=false` được giữ lại. File media/source và bản sao lưu riêng tư không bị xóa.

## Kiểm chứng và sao lưu

- Đã diễn tập trên database MySQL local ngẫu nhiên dùng một lần với bản sao dữ liệu; khóa ngoại bật khi xóa. Sau diễn tập, database này được dọn.
- Đã kiểm tra công cụ từ chối tài khoản bị đổi mục đích sử dụng, trang phục thiếu provenance hoặc phân công thợ thử trên đơn không thuộc seed còn hoạt động.
- Trong transaction thật, đối chiếu từng bản ghi giữ lại, bao gồm tiền và các quan hệ. Không tắt khóa ngoại khi cleanup trên database đang dùng.
- Snapshot/schema trước audit, snapshot ngay trước khi xóa, kế hoạch, kết quả diễn tập và báo cáo commit được lưu riêng tư trong `.workflow-tools/mysql-mt-cleanup/2026-12-09T03-26-30-779Z/`, ngoài Git. Không đưa các file này hoặc dữ liệu tài khoản vào repository.
- Marker manual test giữ dạng tombstone có checksum payload cũ; marker import/schema ngoài phạm vi không đổi. `manual-test:mysql:v1:removed` ngăn công cụ seed tự tạo lại dữ liệu vừa xóa.

Lệnh kiểm tra chỉ đọc: `node ops/cleanup-mysql-manual.cjs verify .workflow-tools/mysql-mt-cleanup/2026-12-09T03-26-30-779Z`.
