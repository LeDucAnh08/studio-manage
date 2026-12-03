# Kiểm tra API và nghiệp vụ MySQL — 02/12/2026

Ứng dụng chính dùng MySQL Railway qua `backend/.env`. Mongo được giữ dưới dạng cấu hình comment; instance Mongo của dự án tại 27020 đã dừng. Email vẫn tắt, SePay vẫn provider Test/sandbox và BullMQ dùng namespace của MySQL. Không thay các lựa chọn này để làm kiểm thử đạt.

## Kết quả đã xác minh

| Phạm vi               | Bằng chứng chạy mới                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------------------- |
| Backend MySQL         | 47/47, không fail, skip hoặc cancel; database test ngẫu nhiên, tách khỏi Railway                           |
| Frontend              | 585/585 trong 64 file                                                                                      |
| API Railway đang chạy | 57/57 kiểm tra chỉ đọc và quyền, dùng bảy tài khoản seed                                                   |
| Build và check        | Backend và frontend đạt TypeScript, format/check và build                                                  |
| Schema và UML         | Generator `--check` đạt; UML vẫn loại nhóm `he_thong_va_chuyen_doi`                                        |
| Runtime               | API 5002 và frontend 4001 trả 200; worker MySQL có heartbeat, Redis 6385 PONG; Mongo 27020 không lắng nghe |

API thực bao gồm đăng nhập, role/tài khoản, danh mục, gói/concept, lớp/học sinh, lịch, thu chi/báo cáo, feed và danh sách ba dịch vụ, dashboard admin/thợ, portfolio, thông báo, SePay receipts và background jobs. Ca lịch hợp lệ tải 42 ngày; ca 43 ngày trả 400. Anonymous, khách truy cập API nhân viên, thợ truy cập tài chính/tài khoản và truy cập lịch thợ khác bị chặn đúng quyền.

Regression SQL kiểm tra JWT/ID cũ, tài khoản bị khóa, một role, chống nâng quyền, transaction rollback, khóa đồng thời, retry/idempotency, timeout/kết nối rảnh, ba ngày lịch Việt Nam, lịch/kho và expiry, cọc thuê 30%, webhook SePay và bút toán, roster/snapshot/lịch sử, portfolio duyệt revision bất biến, album/chọn ảnh/upload/bàn giao/góp ý và BullMQ thật trên Redis test 6386. CRUD lớp, học sinh, danh mục, thu chi và lịch được kiểm tra qua HTTP. Drive/Sheet dùng HTTP fixture riêng.

## Lỗi đã sửa khi kiểm tra

1. **Link nhập học sinh của lớp mới trả 404:** bên tạo link dùng hash JSON của token trong khi bên đọc dùng SHA-256 token nguyên bản. Bên tạo nay dùng hash nguyên bản; bên đọc nhận cả hai dạng để giữ link MySQL đã cấp trước đó. Vẫn yêu cầu phiên đăng nhập, token đúng và token chưa bị thu hồi; API public chỉ trả tổng số học sinh, không lộ roster.
2. **Kiểm tra lịch concept có quá nhiều truy vấn:** gom dữ liệu thợ, lịch, hold, giờ bận và portfolio theo ngày. Trên Railway, lượt đo trước khoảng 123,6 giây; lượt cuối khoảng 7,3 giây. Test so sánh toàn bộ slot với helper xác nhận gốc tại các biên buffer, lịch legacy thiếu giờ, giờ bận và hold còn/hết hạn.
3. **Danh mục thuê theo ngày có quá nhiều truy vấn theo mẫu/size:** gom DTO và dữ liệu kho/giữ hàng. Lượt đo trước khoảng 116,2 giây; lượt cuối khoảng 5,5 giây. Test so sánh với kiểm tra kho khi checkout cho quá hạn, cleaning, các phase trùng, expiry và lịch legacy chưa rõ size.

Các thay đổi gom truy vấn chỉ phục vụ đọc. Đặt/chốt đơn vẫn kiểm tra lại trong transaction và khóa tài nguyên theo cơ chế hiện có. Không cache kết quả khả dụng hoặc nới điều kiện thanh toán/kho/lịch.

## Trình duyệt thật

Chrome dùng profile riêng, API thật và MySQL test cô lập. Đã đi qua đăng nhập, gửi portfolio, lưu nháp mới khi pending, admin duyệt đúng snapshot, giữ nháp mới và sửa giá concept. Khách đã đặt thuê, kỉ yếu và concept qua giao diện; nhận cọc bằng signed webhook fixture, xác nhận lịch kỉ yếu và đối chiếu ba payment/bút toán.

Lượt cuối đạt 13 nhóm kiểm tra, bao gồm màn hình admin chi tiết cả ba dịch vụ, sáu tab kỉ yếu/năm tab thuê, roster trong hồ sơ đơn và lớp liên kết, tên thợ chính và lịch thợ 42 ô hiển thị đúng một lịch concept/một lịch kỉ yếu được phân công. Không ghi nhận lỗi JavaScript hoặc HTTP/network API; request bị hủy khi chuyển trang được phân biệt với lỗi thực. Kết quả `passed:true`, ảnh các đơn, portfolio, concept editor và lịch thợ được lưu riêng.

## Giới hạn và cách chạy lại

Không chuyển tiền, gửi email hoặc gọi Drive/Sheet thật để kiểm tra thao tác ghi. Railway chỉ được đọc bằng tài khoản seed; các ca pending/pending portfolio dành cho manual test không bị dùng làm ca thanh toán/duyệt giả. Các lần nhập, duyệt, nhận cọc và CRUD trong kiểm thử dùng database riêng có guard tên/instance và được dọn sau khi chạy.

Một số API trên kết nối API local → Railway còn chậm: báo cáo tiền mặt khoảng 90,9 giây, công nợ 82,1 giây, dashboard 36,2 giây và lịch cá nhân 36,0 giây trong lượt đo này. Đây là số đo một lượt kiểm tra, không phải benchmark tải. Frontend check còn 5 cảnh báo Fast Refresh; build còn cảnh báo Browserslist, vòng chunk vendor và bundle lớn. Các cảnh báo được giữ rõ trong log, không tắt rule để làm check qua.

```powershell
yarn workspace studio-management-backend test:mysql
yarn workspace studio-management-frontend test
yarn workspace studio-management-backend run check
yarn workspace studio-management-frontend run check
yarn workspace studio-management-backend build
yarn workspace studio-management-frontend build
node ops/verify-mysql-api.cjs
node ops/mysql-ui-smoke.cjs
```

Hai lệnh `ops` cần môi trường MySQL/Chrome và bộ seed đã được cấu hình. Bộ SQL và browser dùng instance test MySQL của dự án, không khởi động Mongo để chạy bộ E2E cũ. Bằng chứng riêng tư nằm tại `.workflow-tools/mysql-api-verification` và `.workflow-tools/mysql-ui-smoke`; không commit credentials, token, nội dung cá nhân hoặc ảnh chụp dữ liệu thật. Xem thêm [cutover](mysql-cutover-report.md) và [manual test](../mysql-manual-test.md).
