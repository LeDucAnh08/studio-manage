# Dữ liệu manual test trên MySQL

**Đã xóa theo yêu cầu ngày 09/12/2026.** Bộ `[MT]` được gỡ khỏi MySQL đang dùng; hướng dẫn seed và tài khoản bên dưới chỉ còn là lịch sử. Seed marker `manual-test:mysql:v1:removed` và công cụ seed chặn tạo lại/refresh. Không tự chạy lại seed; cần yêu cầu mới nếu muốn dựng lại dữ liệu thử. Xem [báo cáo cleanup](database/mysql-mt-cleanup-2026-12-09.md). Cơ chế giả lập thanh toán development vẫn dùng được với đơn thử do người dùng tự tạo.

Bộ seed này bổ sung cho dữ liệu đã chuyển từ MongoDB sang MySQL Railway, theo yêu cầu ngày 02/12/2026. Công cụ đọc **chung `backend/.env`**, kiểm tra `DB_ENGINE=mysql`, fingerprint của instance, email tắt và SePay provider Test. Không chạy seed MongoDB để bổ sung cho ứng dụng MySQL.

## Bắt đầu

```powershell
node ops/seed-mysql-manual.cjs apply
node ops/seed-mysql-manual.cjs verify
node ops/seed-mysql-manual.cjs smoke
```

`apply` tạo từng nhóm trong transaction và ghi seed marker cùng transaction. Chạy lại giữ nguyên tài khoản, mật khẩu, đơn và tiến độ đã thao tác; không xóa toàn bộ dữ liệu hay reset nghiệp vụ. Có thể chạy lại sau gián đoạn. Các đơn mới có nhãn `[MT-...]`, tài khoản có tiền tố `manual.v1.`.

Tài khoản, mật khẩu, ID và liên kết chính xác nằm trong **`.workflow-tools/mysql-manual-test/guide.md`** trên máy đã chạy seed. Thư mục này được giới hạn quyền và bỏ qua bởi Git. Không đưa nội dung file vào tài liệu công khai hoặc commit. Tài khoản cũ giữ nguyên mật khẩu.

## Những khoảng trống trước khi bổ sung

| Nhóm            | Dữ liệu đã chuyển                                                       | Bổ sung seed                                                                                                      |
| --------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Kỉ yếu          | Một đơn đã chốt thiếu cả 30 học sinh; một học sinh thiếu số đo/size     | Điền dữ liệu minh họa, giữ snapshot tiếp nhận và lưu lịch sử thay đổi; thêm các ca dưới đây                       |
| Thuê trang phục | Cả 3 đơn ở bước yêu cầu; chưa có giao/trả/đối soát                      | Đơn đã cọc, đủ tiền, đang thuê, quá hạn, đã trả, phụ phí, hoàn cọc cũ                                             |
| Portfolio       | 4 bản công khai cũ, không có ảnh tác phẩm hoặc bản chờ duyệt/bị từ chối | 2 thợ test có đủ bản công khai, pending/rejected và draft mới hơn; thêm ảnh cho hồ sơ cũ bằng revision được duyệt |
| Album/bàn giao  | Chỉ 2 album, 1 ảnh upload; chưa có đủ tình huống sửa từng ảnh           | Album với metadata Drive thực, ảnh bàn giao/thumbnail có file thật, lựa chọn đã khóa, góp ý ảnh và góp ý chung    |
| Gallery gói     | 15 URL thiếu file ở nguồn                                               | Giữ URL, điền **ảnh minh họa có sẵn của dự án**; không tuyên bố khôi phục bản gốc                                 |
| Tài khoản/quyền | Chưa có bộ đăng nhập chuyên cho từng luồng                              | Admin, 2 thợ, 3 nhóm khách, khách khác chủ đơn và khách bị khóa                                                   |

Các bảng rỗng do chưa phát sinh nghiệp vụ, ví dụ `sepay_receipts`, không được lấp bằng giao dịch ngân hàng giả. Khoản thu seed được ghi bằng helper thanh toán tiền mặt và có bút toán đối ứng, nhãn `[MT seed; tiền mặt giả lập]`. Không gửi email hoặc thay đổi chế độ provider/worker.

## Bộ tình huống

### Giả lập thanh toán tạm thời

Theo yêu cầu ngày 09/12/2026, có thể bật `SEPAY_DEMO_UI=true` trong `backend/.env` rồi khởi động lại backend. Mặc định trong mã nguồn và `.env.example` vẫn tắt. Giữ `NODE_ENV=development`, `SEPAY_MODE=sandbox`, các opt-in fingerprint MySQL hiện có và `EMAIL_ENABLED=false`. Sai môi trường/database, bật email hoặc maintenance sẽ khóa chức năng. Không cần đổi database hoặc chạy lại seed.

Khách sở hữu đơn và Admin (0/1) thấy nút **Giả lập thanh toán** tại QR còn hiệu lực: checkout cọc kỉ yếu/concept/thuê, phần tiền thuê còn lại, các khoản thu concept và đơn in. Sale/thợ không được dùng API. Nút gọi `POST /api/payments/sepay/sandbox/simulate` với `{ reference }` và `Idempotency-Key`, thanh toán đúng phần còn thiếu, dùng cùng transaction với luồng nhận tiền và xác nhận tài nguyên hiện có. Không bỏ qua duyệt, đồng ý báo giá, hạn thanh toán, lịch, tồn kho hoặc các bước chụp/bàn giao. Lỗi xác nhận rollback toàn bộ; gửi lặp không thu hai lần.

Không chuyển tiền qua ngân hàng hoặc gọi SePay. Dữ liệu giả lập **được lưu vào database đang chọn**, gồm receipt `LOCAL-UI-*`, khoản thu, bút toán và lịch sử có người thực hiện/nhãn "Giả lập thanh toán development — không chuyển tiền thật". Dùng đơn thử vì các số liệu này được tính trong báo cáo của database đó. Email tiếp tục tắt. Đặt `SEPAY_DEMO_UI=false` rồi khởi động lại backend để ẩn nút và khóa API; dữ liệu đã tạo được giữ nguyên.

Kiểm chứng: `node --require ./tests/environment.cjs --test --test-concurrency=1 tests/mysql-service-orders.cjs tests/mysql-print-orders.cjs` trong `backend` dùng database MySQL local ngẫu nhiên, không dùng Railway. Fixture áp dụng các migration CRM/lớp mới sau pull. Baseline mới có thêm CHECK `compensation_price >= 0`, nên kiểm tra fresh schema đòi đúng 197 CHECK; nâng cấp baseline cũ giữ nguyên số đếm lịch sử.

Kết quả ngày 09/12/2026: 25 kiểm thử backend và 45 kiểm thử frontend đạt; TypeScript hai phía và ESLint các file frontend thay đổi đạt. Chrome với profile riêng kiểm tra ba checkout trên desktop/mobile, POST + cập nhật xác nhận, ẩn nút khi hết hạn/live và không tràn ngang. Kiểm tra Chrome dùng phản hồi API giả; hành vi SQL thật được kiểm chứng bằng các suite backend cô lập ở trên.

| Mã  | Tình huống                                    | Có thể kiểm tra                                                               |
| --- | --------------------------------------------- | ----------------------------------------------------------------------------- |
| Y01 | Kỉ yếu chờ duyệt                              | Admin duyệt, ekip, giữ lịch và chuyển sang cọc                                |
| Y02 | Kỉ yếu chờ cọc                                | QR/countdown, hết hạn, nhận tiền Test                                         |
| Y03 | Kỉ yếu đã chốt, danh sách đang trống có chủ ý | Nhập học sinh, liên kết thu thập, size/số đo, chi tiết lớp                    |
| Y04 | Kỉ yếu trong cửa sổ lịch chụp                 | Badge “Đang chụp” theo giờ thật, quyền thợ được giao                          |
| Y05 | Kỉ yếu hậu kỳ, album mở                       | Đồng bộ Drive, chọn ảnh, ghi chú, chốt lựa chọn                               |
| Y06 | Kỉ yếu đã bàn giao                            | Xem/tải ảnh, nghiệm thu hoặc yêu cầu chỉnh sửa                                |
| Y07 | Kỉ yếu yêu cầu chỉnh sửa                      | Góp ý từng ảnh và góp ý chung, xử lý và giao phiên bản mới                    |
| Y08 | Kỉ yếu hoàn thành                             | Bàn giao đã nghiệm thu, phản hồi khách, báo cáo                               |
| Y09 | Kỉ yếu hủy còn tiền cần hoàn                  | Đối soát và hoàn tiền                                                         |
| C01 | Concept chờ cọc                               | Checkout và countdown đúng hạn                                                |
| C02 | Concept nhiều người, đã cọc                   | Số đo từng người, chuẩn bị trang phục, lịch/thợ, đổi lịch theo rule           |
| C03 | Concept đã chụp, đang chọn ảnh                | Ảnh Drive thực, chọn quá quota và phát sinh phí                               |
| C04 | Concept đã giao ảnh                           | Xem/tải, nghiệm thu, phản hồi miễn phí                                        |
| C05 | Concept đang sửa miễn phí                     | Xử lý góp ý từng ảnh và góp ý chung                                           |
| C06 | Concept sửa có phí                            | Hai vòng miễn phí đã giải quyết; yêu cầu phát sinh đã báo giá, chờ thanh toán |
| C07 | Concept hoàn thành                            | Ảnh đã nghiệm thu và đánh giá                                                 |
| C08 | Concept hủy, chờ hoàn                         | Refund theo snapshot                                                          |
| R01 | Thuê chờ cọc                                  | Giữ hàng và cọc 30% trong hạn                                                 |
| R02 | Thuê đã cọc 30%                               | Còn 70%, chưa đủ điều kiện giao                                               |
| R03 | Thuê đủ tiền, nhận hôm nay                    | Giao hàng trong giờ phục vụ                                                   |
| R04 | Đang thuê, chưa đến hạn                       | Chi tiết trang phục, hạn trả, nhận trả                                        |
| R05 | Đang thuê quá hạn                             | Tồn khả dụng giữ tới khi nhận trả, phụ phí                                    |
| R06 | Đã trả, đối soát chưa chấp nhận               | Khách xác nhận phụ phí, thu khoản còn lại                                     |
| R07 | Hoàn thành, có một trang phục hỏng            | Bút toán phụ phí, trả đồ, kho good/damaged                                    |
| R08 | Đơn lịch sử có cọc đảm bảo                    | Hoàn cọc theo snapshot cũ, không áp rule mới ngược lịch sử                    |
| R09 | Hết hạn cọc, đã nhận thiếu                    | Payment review và khoản cần hoàn                                              |

Giữ 4 concept và 5 gói hiện có, không thêm dịch vụ giả hoặc vai trò đã ngừng. Có 3 mẫu trang phục seed riêng: mẫu đủ tồn kho để thử luồng, mẫu chỉ có 1 món mỗi size để thử thiếu hàng và mẫu có 2 bộ đang được thuê quá hạn. Mẫu quá hạn tách riêng để kiểm tra chặn khả dụng mà không buộc mọi ca thuê khác đối soát lại cùng một mẫu.

## Thời gian và chạy lại

Ngày chụp/thuê được tính tương đối khi tạo. Y04 chỉ hiển thị “Đang chụp” trong khoảng lịch thật; R03 phụ thuộc ngày nhận và giờ phục vụ. Lệnh `apply` không dời các ca này khi chạy lại.

C01 và R01 dùng **15 phút** giữ chỗ theo chính sách hiện tại. Y02 dùng số giờ giữ cọc của gói. Khi ca cọc hết hạn hoặc đã được thao tác xong:

```powershell
node ops/seed-mysql-manual.cjs refresh-pending
```

Lệnh tạo thế hệ mới cho các ca cọc đã kết thúc, giữ lại đơn/QR/thanh toán cũ và cập nhật hướng dẫn riêng. Không gia hạn QR cũ hoặc đổi rule toàn hệ thống. Nếu ca mới nhất còn pending và chưa hết hạn thì giữ nguyên.

## Kiểm chứng và phạm vi

`verify` kiểm tra marker, đối ứng thanh toán/bút toán, tiền thuê theo ngày và cọc 30%, roster/số đo, revision portfolio công khai, file gallery, checksum/thumbnail bàn giao, quyền sở hữu ảnh góp ý và vai trò đã ngừng. `smoke` đăng nhập qua API thực, đọc các đơn bằng khách/admin, thử khác chủ đơn, tài khoản khóa, portfolio và liên kết album/nhập học sinh.

Album concept hậu kỳ có khoản thanh toán cuối liên kết payment request đã trả theo đúng gate hiện tại. Link album dùng `#access=...`; ứng dụng gửi token bằng header `X-Album-Token`. Link nhập học sinh dùng hash theo helper workflow hiện có. Seed bổ sung dữ liệu đáp ứng các gate này, không nới quyền hoặc sửa luồng.

Bằng chứng riêng: `audit-before.json`, `audit-after.json`, `verification.json`, `api-smoke.json`, `fixtures.json`, `asset-manifest.json` và các seed marker `manual-test:mysql:v1:*`. Không thay snapshot hoặc bằng chứng migration ban đầu. Ảnh local cần được triển khai cùng kho media nếu đưa API lên máy khác; chỉ DB Railway không chứa byte ảnh local. Album Drive phụ thuộc quyền truy cập thư mục nguồn hiện tại.
