# Nghiệm thu chuyển MySQL — 02/12/2026

Ứng dụng đã chuyển sang MySQL Railway `railway` tại `reseau.proxy.rlwy.net:28138`, phiên bản 8.4.13, `lower_case_table_names=0`, TLS có xác minh CA. API/frontend/worker vẫn chạy local. Maintenance đã tắt.

## Cấu hình và vận hành

- Dùng chung `backend/.env` cho runtime và công cụ migration; file `backend/.env.mysql` đã xóa theo yêu cầu. Giữ nguyên JWT, Redis, Drive/media và cấu hình provider gốc. Theo yêu cầu sau cutover, `MONGO_URI` được giữ nguyên giá trị dưới dạng comment và Mongo Windows của dự án đã dừng.
- `DB_ENGINE=mysql`, `MYSQL_MAINTENANCE_MODE=false`, `MYSQL_MIGRATION_WRITES_FROZEN=false`. Email vẫn tắt; SePay vẫn provider Test/sandbox, ghim opt-in theo đúng fingerprint MySQL; BullMQ vẫn bật.
- Frontend: `http://localhost:4001`; API: `http://127.0.0.1:5002`. Worker có heartbeat, Redis 6385 trả PONG. Các tiến trình kiểm chứng 4017/5017 đã dừng.
- Tunnel webhook cũ đã nối lại cổng 5002. HTTPS health 200; webhook không có chữ ký trả 401. Không tạo thanh toán giả trên database chính.
- Atlas và các snapshot/config backup riêng tư vẫn giữ nguyên. Sau khi MySQL mở ghi, không đổi engine trở lại Mongo nếu chưa đối chiếu dữ liệu phát sinh.

## Dữ liệu và kiểm chứng

Baseline 001 giữ nguyên SHA256 `3b7a1bdd3aea025e2be197b0a8bbdba47b1d2d137b1890424b71cb51a1994248`. Migration 002 bổ sung tương thích nguồn. Đích hiện có 57 bảng, 103 FK, 196 CHECK enforced và 7 generated columns.

Diễn tập database riêng trên Railway 8.4 và import chính đều giữ FK/CHECK bật, đối chiếu từng trường/JSON và ánh xạ ID. Snapshot capture sau khi xác minh nguồn dừng trùng hoàn toàn các collection với bản đã diễn tập; hash đối chiếu được lưu. Import và receipt commit cùng transaction, sau đó verify độc lập trước replay webhook và chạy worker.

| Dữ liệu                                     |           Đã chuyển |
| ------------------------------------------- | ------------------: |
| Tài khoản / vai trò                         | 29 / 4 (0, 1, 3, 6) |
| Đơn kỉ yếu / concept / thuê                 |           9 / 7 / 3 |
| Lớp / học sinh                              |              3 / 31 |
| Trang phục / dòng kho theo size, tình trạng |            26 / 101 |
| Gói kỉ yếu / concept                        |               5 / 4 |
| Portfolio / album                           |               4 / 2 |
| Ảnh Drive / ảnh upload                      |              70 / 1 |
| Yêu cầu thanh toán / khoản nhận / bút toán  |          11 / 6 / 6 |
| Tổng tiền nhận khi chuyển                   |          2.094.000đ |
| Ánh xạ ID cũ                                |                 669 |

Không có payment thiếu bút toán hoặc sai đơn/số tiền. 8 category có creator đã xóa được chuyển `created_by=NULL` theo phê duyệt, ID gốc nằm trong snapshot và báo cáo; 6 category vốn không có creator giữ nguyên trạng thái nguồn. Tổng cộng 14 category có `created_by=NULL`, không tự gán admin thay người tạo cũ.

Đã xác minh 2 file ảnh bàn giao/thumbnail còn nguyên, gồm checksum byte khi tải qua API thật. Đúng 15 ảnh gallery đã thiếu ở nguồn được giữ tham chiếu và ghi danh sách riêng theo quyết định người dùng; file thiếu mới hoặc đổi checksum vẫn chặn migration.

## Bằng chứng kiểm thử

- Backend MySQL: 38/38 test, không bỏ qua test; transaction, concurrency, idempotency, SePay, quyền, portfolio moderation, album/delivery, worker và migration.
- Frontend: 64 file / 585 test đạt; test chọn một vai trò được chạy lại sau sửa kiểu TypeScript. Build và check backend/frontend đạt; frontend còn 5 cảnh báo ESLint có sẵn.
- Chrome với MySQL fixture thật: gửi portfolio, giữ nháp mới, admin duyệt đúng pending snapshot và sửa giá concept đã ghi được SQL.
- Railway thật: 66 kiểm tra API/quyền/JWT cũ/19 hồ sơ đơn/album/byte ảnh đạt; 8 màn hình admin/thợ/khách có dữ liệu thật đạt, không có lỗi JavaScript hoặc lỗi HTTP API. Cổng chính 4001 được kiểm tra Chrome lại sau mở ghi.
- Worker thật: đã kiểm tra start/heartbeat/stop có ACK trong maintenance, sau đó khởi động bình thường. Journal không có webhook tồn tại thời điểm replay; kiểm thử journal/replay/crash safety dùng fixture cô lập.
- Khi kiểm tra dữ liệu thật đã sửa đọc DECIMAL có đuôi `.00`, gom truy vấn roster/size và thu hẹp middleware feed nhân viên để giữ quyền danh sách đơn riêng của khách. Có regression test tương ứng.

Bằng chứng có dữ liệu nguồn, ảnh chụp, quyết định cho từng ID/file và báo cáo `cutover-complete.json` nằm riêng trong `.workflow-tools/mysql-refactor`, không đưa vào Git. Các log test nằm trong `.workflow-tools`.

## Giới hạn đã quan sát

Một số API danh sách còn nhiều truy vấn đọc khi API chạy local và DB ở Railway. Trong smoke chạy tối đa 3 request đồng thời, `/api/bookings` admin mất khoảng 84,5 giây, danh sách booking khách khoảng 55,1 giây, danh sách concept khoảng 44 giây. Feed dùng chung đã hiển thị đúng; có thể tiếp tục gom truy vấn/projection cho các API danh sách cũ để giảm thời gian chờ. Đây không phải số đo tải production.

Tại thời điểm cutover, 15 ảnh gallery nguồn bị thiếu chưa có file vật lý; tham chiếu và báo cáo nguồn được giữ nguyên. Sau đó người dùng xác nhận dữ liệu đều là seed và yêu cầu bổ sung để manual test. Ngày 02/12/2026, đã điền ảnh minh họa từ tài nguyên có sẵn của dự án vào đúng URL cũ; đây không phải khôi phục byte ảnh gốc.

## Bổ sung seed sau cutover

Theo yêu cầu manual test, đã thêm 26 tình huống (9 kỉ yếu, 8 concept, 9 thuê) bằng công cụ idempotent `ops/seed-mysql-manual.cjs`, dùng chung `backend/.env`. Lần seed đầu đưa tổng số lên 45 đơn, 37 tài khoản, 9 lớp / 145 học sinh, 28 trang phục / 110 dòng kho, 12 album, 9 bản bàn giao / 25 ảnh upload, 24 ảnh portfolio và 3 phản hồi. Giữ 4 concept / 5 gói hiện có. Lệnh refresh tạo thêm thế hệ ca cọc khi cần, không xóa đơn hết hạn; số lượng hiện hành nằm trong báo cáo riêng.

Đã bổ sung roster 30 học sinh còn thiếu, số đo còn trống, cọc minh họa 4.950.000đ của đơn seed đã chốt nhưng chưa có khoản thu, góp ý chung cho yêu cầu sửa cũ và album minh họa cho đơn concept cũ đã hoàn thành. Giữ snapshot migration ban đầu, giá/điều khoản và các ID cũ. Các khoản thu mới dùng nguồn tiền mặt manual có bút toán đối ứng; không tạo receipt SePay giả hoặc gửi email.

Hai tài khoản thợ test có public/pending/rejected/draft để kiểm tra duyệt portfolio. Các hồ sơ cũ được bổ sung ảnh bằng revision đã duyệt, giữ bản public cũ trong lịch sử. File ảnh và mật khẩu nằm ở kho riêng, không commit. Hướng dẫn đầy đủ: [mysql-manual-test.md](../mysql-manual-test.md); bằng chứng sau seed trong `.workflow-tools/mysql-manual-test`.

Đã tách ca quá hạn sang mẫu seed riêng để không làm các ca thuê còn lại cùng đối soát mẫu chung khi mở chi tiết. Sau bổ sung này có 29 trang phục / 111 dòng kho; giá, số lượng và khoản thu của ca quá hạn được giữ nguyên.

Kiểm tra sau bổ sung: 89 kiểm tra API thực đạt, gồm đọc đơn/album bằng admin và khách, quyền khác chủ đơn, link nhập học sinh/chia sẻ, bản public và draft portfolio, tải byte ảnh bàn giao khớp checksum. Sau làm mới QR có thêm 30 kiểm tra đạt cho các ca hiện hành. Kiểm tra toàn vẹn SQL và chạy lại seed không tạo trùng đều đạt. Tài khoản và link mới nhất được ghi vào hướng dẫn riêng.

Smoke sau thời gian API để không phát hiện một kết nối Railway cũ bị `ECONNRESET` và worker mất heartbeat do lệnh SQL bị treo. Đã bật dọn kết nối rảnh của mysql2 bằng `maxIdle < connectionLimit`, `idleTimeout=30000` và timeout 30 giây cho mỗi lệnh SQL; timeout đóng socket. Transaction ghi không tự retry khi mất kết nối; lỗi tại COMMIT vẫn báo chưa xác định kết quả. Đã thay đúng worker treo, giữ Redis/namespace và hàng đợi durable. Regression MySQL đạt 40/40, gồm kiểm tra timeout, reconnect và BullMQ thực trên Redis test cô lập.

Kiểm chứng API và nghiệp vụ sau khi tắt Mongo, gồm các sửa lỗi link nhập học sinh và gom truy vấn khả dụng: [báo cáo kiểm chứng MySQL](mysql-verification-report.md).

Quyết định: [ADR-047](../decisions/047-mysql-runtime-cutover.md). Khởi động lại và khôi phục: [runbook](mysql-cutover.md).
