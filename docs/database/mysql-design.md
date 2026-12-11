# Thiết kế cơ sở dữ liệu MySQL cho hệ thống quản lý studio

Ngày lập: 30/11/2026. Trạng thái: **đã triển khai và cutover ngày 02/12/2026** theo [ADR-047](../decisions/047-mysql-runtime-cutover.md).

Cập nhật 02/12/2026: persistence SQL và moderation portfolio đã triển khai; dữ liệu Atlas đã diễn tập trên MySQL local/Railway 8.4, nạp và verify từng trường/JSON/alias trước mở ghi. API/worker chính hiện dùng MySQL; frontend/Redis vẫn local. Cấu hình dùng chung `backend/.env`. Xem [nghiệm thu và giới hạn](mysql-cutover-report.md), [tiến độ](../../tasks/mysql-refactor/todo.md) và [quy trình cutover](mysql-cutover.md).

DBML/UML và SQL 001 là baseline bất biến. Runtime bổ sung qua [002-source-compatibility.sql](mysql/002-source-compatibility.sql): metadata role, photo version `-1`, giao dịch tài chính bằng 0, payment `unallocated`, revision `awaiting_payment`/`accepted_at`, nguồn delivery, góp ý Drive/local/general và các trường điều khiển worker. Bản sau 002 vẫn có 57 bảng; FK/CHECK lần lượt là 103/196.

Mốc lịch sử 01/12/2026: tạo [SQL khởi tạo](mysql/001-initial-schema.sql), dựng [MySQL local riêng](mysql-local.md) 8.0.43 và nạp baseline lên [Railway MySQL 8.4.13](railway.md). Trạng thái vận hành sau bước này được cập nhật tại báo cáo ngày 02/12/2026 phía trên.

Mã nguồn đối chiếu ban đầu: root 31bafe2, backend 318f3e9, frontend 9125343. Các tên model trong bảng ánh xạ giữ dấu nguồn tại thời điểm lập; khi triển khai phải đối chiếu thêm các cập nhật develop theo ADR-040–045 (Role, Class, PackageDetail, ConceptDetail, Album/Photo dùng chung và bỏ mùa vụ), không khôi phục collection cũ. Xem ghi chú cập nhật nguồn trong refactor-notes.md.

Checklist mã nguồn cần sửa khi triển khai: [Ghi chú refactor DB](refactor-notes.md). Các mục trong checklist chưa được coi là đã triển khai chỉ vì đã có thiết kế.

Sơ đồ lớp thực thể: [UML và các nhóm chi tiết](uml/README.md), [bản xem HTML](uml/index.html). UML loại nhóm he_thong_va_chuyen_doi theo yêu cầu, không xóa các bảng đó khỏi thiết kế DB.

Thiết kế phục vụ ba dịch vụ hiện có: chụp kỉ yếu, chụp concept và thuê trang phục. Dữ liệu quan hệ đang hoạt động được tách thành bảng có khóa ngoại; giá/điều khoản đã chốt và lịch sử được giữ nguyên theo phiên bản. Giao diện và quy tắc nghiệp vụ hiện hành là đầu vào của việc chuyển đổi.

File [studio-mysql.dbml](studio-mysql.dbml) mô tả **57 bảng**, cột, PK, FK và các chỉ mục chính. Có thể mở file bằng công cụ hỗ trợ DBML hoặc nhập nội dung vào dbdiagram để xem sơ đồ. Các ERD dưới đây tách theo nghiệp vụ để dễ đọc; không đưa toàn bộ 57 bảng vào một hình.

**Mỗi tài khoản có đúng một vai trò**, lưu tại `users.role_id` và tham chiếu `roles.id`, theo xác nhận của người dùng ngày 30/11/2026. Không có bảng nối vai trò. **Tài khoản thợ chụp do admin tạo trực tiếp**, với `role_id=3`; không có bước thợ tự đăng ký hoặc chờ xét duyệt. Thiết kế đích bỏ bảng yêu cầu cấp tài khoản của hệ thống cũ.

**Chưa dùng mùa vụ**, theo yêu cầu ngày 30/11/2026: bỏ bảng `seasons` và các liên kết mùa vụ khỏi schema đích. Danh sách, lịch và thống kê dùng các mốc ngày đang có; không bổ sung bảng hoặc cột mùa vụ thay thế.

**Trang phục kỉ yếu được chuẩn bị theo đơn, size và số lượng**, theo thống nhất ngày 30/11/2026. Gói chụp xác định loại trang phục được bao gồm; số đo và size áo/quần của học sinh nằm trong hồ sơ học sinh và bản ghi thành viên của lần chụp. Không có bảng gán trang phục cho từng học sinh. Studio chọn mẫu cụ thể và lưu số lượng chuẩn bị/giữ kho theo size trong `costume_reservations` của đơn.

**Một concept chứa đầy đủ thông tin dịch vụ**, theo yêu cầu ngày 30/11/2026: giới thiệu, hình ảnh, giá, thời lượng, số người, quota ảnh chỉnh sửa, phí thêm ảnh và trang phục đi kèm. Admin 0/1 được tạo, xem, sửa, xóa concept. Không có bảng gói concept riêng; loại trang phục liên kết trực tiếp qua `concept_costume_types`. Đơn concept trỏ tới concept và giữ snapshot đã chốt.

**Đặt concept trước tối thiểu 3 ngày lịch**, theo xác nhận cuối cùng ngày 30/11/2026. Dùng ngày Việt Nam: ngày chụp >= ngày hiện tại + 3. Ví dụ đặt ngày 01/12 được chọn chụp từ 04/12, trong các khung giờ hợp lệ; không yêu cầu đủ khoảng 72 giờ tính đến từng phút. Đây là rule cố định tại service, không cần thêm cột hoặc bảng DB.

**Bỏ bảng cấu hình giờ studio** theo yêu cầu ngày 30/11/2026. Bộ rule ở mục 1.2 đã được người dùng đồng ý, được định nghĩa cố định tại service; không chuyển sang một bảng settings khác hoặc tạo giao diện sửa rule.

**Portfolio thợ cần admin duyệt trước khi công bố bản sửa**, theo yêu cầu ngày 30/11/2026. Giữ bản đã công khai từ trước; mọi bản sửa mới phải gửi duyệt. Bản đang chờ hoặc bị từ chối không thay bản công khai. Thiết kế lưu nội dung theo phiên bản và người duyệt, không giới hạn còn hai dòng draft/published.

**Roster kỉ yếu dùng chung bảng studentYearbook**, theo yêu cầu ngày 30/11/2026. Gộp dữ liệu thành viên đang làm việc theo đơn và hồ sơ học sinh vào một bảng. Học sinh của đơn có order_id ngay khi nhập; class_id có thể NULL trước khi lớp được tạo. Liên kết lớp chỉ cập nhật dòng hiện có, không sao chép sang danh sách thứ hai. Hồ sơ học sinh legacy chưa có đơn vẫn được giữ với class_id và order_id=NULL.

**Danh sách ban đầu lúc gửi đơn được lưu bằng snapshot**, theo yêu cầu ngày 30/11/2026. Không có bảng intake học sinh riêng; yearbook_orders.intake_students_snapshot giữ mảng đầu vào ban đầu. Roster hiện hành ở studentYearbook và lịch sử sửa roster ở member_roster_history.

## 1. Quy ước và ranh giới

| Nội dung | Thiết kế đề xuất |
|---|---|
| Hệ quản trị | MySQL 8.4, InnoDB, `utf8mb4` |
| Tên | Mặc định `snake_case`, tên bảng số nhiều; riêng hồ sơ lớp và học sinh dùng đúng tên `classYearbook`, `studentYearbook` theo yêu cầu người dùng |
| Khóa chính | `BIGINT UNSIGNED`; bảng nối dùng PK ghép; bảng chi tiết đơn dùng chung PK với `orders` |
| ID từ MongoDB | Lưu trong `legacy_id_map` cùng collection và đường dẫn subdocument; không đổi ObjectId thành số |
| Tiền | `DECIMAL(18,0)`, đơn vị VND; khoản nhận/hoàn lưu số dương, phân biệt bằng `kind`; chênh lệch giá được phép âm |
| Số đo | `DECIMAL(6,2)` cho cm/kg; số lượng trang phục và số người là số nguyên |
| Thời gian | `DATETIME(3)` UTC; API xử lý múi giờ Việt Nam; ngày thuê là `DATE` theo lịch Việt Nam |
| Dữ liệu thiếu | Dùng `NULL` khi chưa biết/không áp dụng; không dùng ngày giả hay ID 0 |
| Cập nhật đồng thời | Cột `version` và cập nhật có điều kiện; các thao tác nhiều bảng dùng transaction |
| Xóa | Mặc định FK `RESTRICT`; vô hiệu hóa tài khoản/danh mục thay vì xóa chứng từ. Xóa dữ liệu con chỉ theo quy trình rõ ràng |
| Chỉ mục chuỗi | Username theo quy tắc so sánh hiện tại; token/hash/key/reference dùng so sánh phân biệt hoa thường (`ascii_bin` hoặc `utf8mb4_bin`) |

DBML thể hiện quan hệ và unique index, **không tự thực thi** mọi CHECK hoặc transaction ghi trong tài liệu. Khi tạo migration SQL phải chuyển đầy đủ các ràng buộc ở mục 7. Không dùng MariaDB thay thế mà chưa kiểm tra tương thích.

Các bảng có `id` tăng tự động phải được tạo thành `BIGINT UNSIGNED AUTO_INCREMENT` trong SQL. Kiểu tiền/ID của driver MySQL cần chuyển qua DTO có kiểm tra miền giá trị: không ép số vượt `Number.MAX_SAFE_INTEGER` thành JavaScript Number. ID nội bộ nên truyền dạng chuỗi; adapter vẫn nhận ID MongoDB cũ.

### 1.1 Đối chiếu luồng hiện có khi chỉnh từng phần DB

Theo yêu cầu ngày 30/11/2026, **luồng đang có là chuẩn để thiết kế nơi lưu dữ liệu**. Việc gộp/đổi/bỏ bảng không tự cho phép thay bước đặt dịch vụ, điều hướng, biểu mẫu, phân quyền, trạng thái, thời hạn, cách tính tiền hoặc điều kiện xác nhận/bàn giao/hoàn tiền.

Mỗi phần trước khi triển khai cần truy vết model → route/controller/service → API/DTO → frontend → kiểm thử tương ứng; ghi rõ dữ liệu cũ nằm ở đâu trong schema mới và adapter nào giữ hành vi bên ngoài. Chỉ thay đổi hành vi trong phạm vi người dùng đã chốt; không tạo lại luồng từ tên bảng.

| Phần đang thiết kế | Điểm tham chiếu mã nguồn | Hành vi cần giữ |
|---|---|---|
| Tài khoản/quyền | [userController](../../backend/src/controllers/userController.ts), [auth](../../backend/src/middleware/auth.ts), [UsersPage](../../frontend/src/pages/UsersPage.tsx) | Admin tạo/quản lý tài khoản; quyền 0/1/3/6; một vai trò theo lựa chọn đã chốt. DTO cũ có thể vẫn trả mảng một phần tử qua adapter |
| Concept | [routes/concepts](../../backend/src/routes/concepts.ts), [conceptBooking](../../backend/src/services/conceptBooking.ts), [conceptDraft](../../frontend/src/services/conceptDraft.ts), [ConceptBookingPage](../../frontend/src/pages/ConceptBookingPage.tsx) | Xem thông tin → chọn ngày/giờ → chọn thợ → chuẩn bị số đo/brief → kiểm tra → đặt/cọc; availability, bản nháp, Back và khôi phục đơn |
| Kỉ yếu | [workflowController](../../backend/src/controllers/workflowController.ts), [bookingCostumes](../../backend/src/services/bookingCostumes.ts), [bookingDelivery](../../backend/src/services/bookingDelivery.ts) | Duyệt/báo giá/cọc/chốt lịch/ekip/giữ kho/roster/bàn giao theo gates và snapshot hiện tại; không gộp trạng thái chỉ vì gộp bảng |
| Thuê trang phục | [rentalController](../../backend/src/controllers/rentalController.ts), [rentalCheckout](../../backend/src/services/rentalCheckout.ts), [rentalAvailability](../../backend/src/services/rentalAvailability.ts) | Giá theo ngày, advance 30%, đơn security cũ, hạn giữ, điều kiện giao/nhận trả/quyết toán/hoàn |
| Thanh toán | [depositPayment](../../backend/src/services/depositPayment.ts), [sepay](../../backend/src/services/sepay.ts), [DepositCheckout](../../frontend/src/components/customer/DepositCheckout.tsx), [PaymentCountdown](../../frontend/src/components/customer/PaymentCountdown.tsx) | Cùng checkout, expiresAt gốc, webhook chống trùng, tiền đến muộn/thiếu/thừa, đối soát; không thay provider mode |
| Lớp/học sinh | [customerController](../../backend/src/controllers/customerController.ts), [CustomerDetailPage](../../frontend/src/pages/CustomerDetailPage.tsx) | Ưu tiên dữ liệu member của đơn liên kết, fallback hồ sơ học sinh cũ, lịch sử lịch chụp và Back context |
| Album/email/worker | [conceptAlbum](../../backend/src/services/conceptAlbum.ts), [bookingDelivery](../../backend/src/services/bookingDelivery.ts), [jobQueue](../../backend/src/services/jobQueue.ts), [worker](../../backend/src/workers/main.ts) | Phiên bản ảnh/đợt chọn/góp ý, quyền hiện tại, snapshot bất biến, outbox/lease/idempotency/barrier và retry gốc |

Các điểm tham chiếu trên chỉ rõ nơi cần đối chiếu; chưa phải kết quả kiểm thử lại toàn bộ nhánh trên MySQL. Các ngoại lệ đã chốt là một vai trò/tài khoản, admin tạo thợ, bỏ mùa vụ khỏi schema, tên classYearbook/studentYearbook và gộp roster vào studentYearbook, chuẩn bị trang phục theo đơn thay vì gán cá nhân, concept chứa một bộ thông tin dịch vụ do admin CRUD, rule concept cố định/báo trước 3 ngày lịch, và admin duyệt các bản sửa portfolio trước khi công bố.

**Tương thích concept:** code hiện dùng `packageId`, response `{concepts, packages}`, URL `/concept-booking/packages/:id/...` và draft có packageId. Lớp truy cập/DTO có thể dựng projection dịch vụ từ concepts và map ID gói cũ sang concept, dù không còn bảng gói. Giữ URL, trình tự bước và draft cũ; không xóa bước xem/chọn dịch vụ hoặc đổi toàn bộ frontend chỉ vì đổi schema. ID gói cũ, draft và snapshot cần đối chiếu riêng khi nguồn có nhiều gói khác nhau.

**Tương thích mùa vụ:** bỏ bảng mùa vụ không tự đồng nghĩa gỡ các bộ lọc/màn hình hiện có. Các truy vấn đang phụ thuộc mùa vụ cần được kiểm kê và xác định cách giữ nghĩa hoặc ghi rõ phần chưa tương thích trước chuyển đổi; không tự biến bộ lọc mùa vụ thành bộ lọc ngày, tự gán mùa mới hoặc tự xóa chức năng giao diện.

### 1.2 Rule lịch concept cố định đã chốt

| Rule | Giá trị áp dụng |
|---|---|
| Mở cửa | 09:00 |
| Đóng cửa | 19:00 |
| Giờ bắt đầu có thể chọn | Mỗi 30 phút từ 09:00, chỉ hiển thị các slot đủ thời lượng và còn tài nguyên |
| Khoảng đệm giữa hai buổi concept | 60 phút; kết thúc 11:00 thì buổi sau sớm nhất 12:00 |
| Đặt trước tối thiểu | 3 ngày lịch Việt Nam; ngày chụp >= ngày hiện tại + 3 |
| Đặt trước tối đa | 90 ngày tính từ thời điểm hiện tại, giữ cách kiểm tra horizon hiện hành |
| Ngày nghỉ cố định | Không có; thứ Bảy/Chủ nhật vẫn được xét lịch trống |
| Sức chứa đồng thời | Một buổi concept cho toàn studio tại một thời điểm, kể cả khác thợ |
| Thời lượng và kết thúc | Lấy duration_minutes từ concept; buổi chụp phải kết thúc trước hoặc đúng 19:00 |
| Múi giờ | Asia/Ho_Chi_Minh |

Các rule được dùng chung cho availability, bước chọn lịch và API tạo/chọn lịch mới. API vẫn quyết định cuối cùng sau khi kiểm tra lại thời gian, thợ và tài nguyên. Rule tối thiểu 3 ngày thay thế khả năng đặt sát giờ/trong ngày của source; không áp hồi tố để hủy đơn/hold đang hợp lệ hoặc chặn thanh toán/xác nhận/bàn giao đơn cũ.

Để giữ luồng hiện có, helper settings có thể trả object cố định với các key camelCase đang dùng, và catalog/manage vẫn có trường settings trong DTO dù không có bảng tương ứng. Frontend hiện chưa có màn hình sửa cấu hình studio, vì vậy không bổ sung màn hình mới. Nhánh backend cập nhật settings cũ không còn là nơi lưu rule; nếu vẫn có bên gọi cần báo rõ không hỗ trợ cập nhật thay vì báo thành công nhưng không thay đổi dữ liệu. Giá trị cấu hình nguồn (nếu có) được đối chiếu/lưu trong bản sao lưu; bộ rule đích lấy đúng các giá trị đã chốt, không tự lấy cấu hình cũ ghi đè.

### 1.3 Admin duyệt portfolio thợ

Luồng đích: **thợ sửa/lưu nháp/xem trước → gửi duyệt → admin duyệt hoặc từ chối → bản được duyệt mới công bố**. Đây là thay đổi nghiệp vụ người dùng yêu cầu, bổ sung cho luồng tự publish hiện có trong [route portfolio](../../backend/src/routes/photographerPortfolio.ts) và [service portfolio](../../backend/src/services/photographerPortfolio.ts). Giữ renderer hồ sơ/ảnh concept hiện tại và khu vực chỉnh sửa của chủ hồ sơ.

1. Chủ hồ sơ active role 3 lưu vào bản state=draft, có revision để chống ghi đè. Ảnh nằm trong photographer_portfolio_images của đúng content_id.
2. Gửi duyệt đóng băng bản nội dung, ảnh, caption và permitted của revision đó; chuyển sang pending_review, ghi submitted_by/submitted_at. Kiểm tra điều kiện publishable như nguồn: ảnh chân dung, nội dung giới thiệu, concept active được phân công và ảnh có quyền công khai. Mỗi hồ sơ tối đa một bản chờ duyệt.
3. Thợ có thể tiếp tục lưu một draft khác nhưng không sửa bản đã gửi. Không cho gửi thêm khi còn pending_review; trả lỗi cụ thể. Admin luôn xem đúng content_id/revision đã gửi, không đọc draft mới nhất để thay thế bản đang duyệt.
4. Admin active role 0/1 duyệt đúng bản pending_review. Khóa/kiểm tra trạng thái và quyền hiện tại; nếu duyệt, ghi approved, reviewed_by/reviewed_at/note, cập nhật published_content_id, published_revision và published=true trong cùng transaction. Kiểm tra lại tính hợp lệ của chủ hồ sơ, concept và ảnh tại thời điểm duyệt.
5. Nếu từ chối, ghi rejected, người duyệt, thời điểm và lý do bắt buộc; giữ nguyên con trỏ/bản công khai cũ. Thợ sửa ở draft rồi gửi một revision mới. Bản approved/rejected trước đó không bị ghi đè để lưu lịch sử quyết định.
6. Khách đọc duy nhất bản mà published_content_id trỏ tới, đồng thời giữ kiểm tra tài khoản active, concept được phân công/active và permitted của nguồn. Bản đã công khai trước khi thêm duyệt được đánh dấu legacy_published, tiếp tục hiển thị theo lựa chọn người dùng; không tự tạo reviewed_by hoặc giả rằng đã có admin duyệt.

Một hồ sơ có nhiều phiên bản nội dung lịch sử, tối đa một draft và một pending_review. Trạng thái approved thể hiện quyết định phê duyệt; bản nào đang công khai do published_content_id quyết định. Vì vậy một hồ sơ có thể có nhiều bản approved cũ nhưng chỉ một bản công khai hiện tại. Cờ published chỉ điều khiển việc hiển thị bản đã có, không được dùng để vượt qua điều kiện phê duyệt.

Quyền xem bản nháp/chờ duyệt và ảnh riêng chỉ dành cho chủ hồ sơ hoặc admin có quyền duyệt, với phiên đăng nhập active. Không đưa ảnh chờ duyệt vào đường dẫn static công khai. Cleanup file phải tính cả tham chiếu của bản gửi duyệt, bản công khai và lịch sử cần giữ, tránh xóa ảnh admin đang xem. Duyệt nội dung không thay assignment concept; ảnh portfolio vẫn chỉ thuộc concept, không mở thêm portfolio kỉ yếu.

## 2. Sơ đồ quan hệ tổng quan

`||` là một, `o|` là không hoặc một, `o{` là không hoặc nhiều. Nhãn FK trong bảng chi tiết cho biết phía giữ khóa ngoại.

```mermaid
erDiagram
    roles ||--o{ users : vai_tro_cua_tai_khoan
    users ||--o{ orders : dat_dich_vu
    orders ||--o| yearbook_orders : chi_tiet_ki_yeu
    orders ||--o| concept_orders : chi_tiet_concept
    orders ||--o| rental_orders : chi_tiet_thue
    classYearbook o|--o{ yearbook_orders : ho_so_lop
    orders o|--o| schedules : lich_van_hanh
    schedules ||--o{ schedule_crew : ekip_thuc_te
    users ||--o{ schedule_crew : duoc_phan_cong
    orders ||--o{ payment_requests : yeu_cau_thanh_toan
    orders ||--o{ payments : ghi_nhan_tien
    payment_requests o|--o{ payments : duoc_thanh_toan
    orders ||--o{ costume_reservations : giu_trang_phuc
    costumes ||--o{ costume_reservations : duoc_giu
    orders ||--o| albums : album_chup
    orders ||--o{ order_events : lich_su
```

Ba nhánh chi tiết trong ERD là **loại trừ nhau**: mỗi đơn phải có đúng một nhánh phù hợp với `service_type`. Một đơn thuê không có album hay lịch chụp. Bảng `schedules` vẫn cho phép lịch cũ chỉ gắn lớp, không có đơn; vì vậy quan hệ với đơn là 0..1 ở cả hai phía.

### 2.1 Tài khoản, lớp và học sinh

```mermaid
erDiagram
    users o|--o{ classYearbook : tao_ho_so
    classYearbook o|--o{ studentYearbook : hoc_sinh_lien_ket
    classYearbook o|--o{ yearbook_orders : don_ki_yeu
    yearbook_orders o|--o{ studentYearbook : roster_theo_don
    users ||--o| photographer_profiles : ho_so_ca_nhan
    photographer_profiles ||--o{ photographer_profile_contents : cac_phien_ban
    photographer_profile_contents o|--o| photographer_profiles : ban_dang_cong_khai
    users o|--o{ photographer_profile_contents : admin_duyet
    photographer_profile_contents ||--o{ photographer_portfolio_images : anh_concept
    concepts ||--o{ photographer_portfolio_images : thuoc_concept
```

`classYearbook` là hồ sơ lớp từ model Customer. `studentYearbook` là danh sách học sinh làm việc theo từng đơn kỉ yếu hoặc hồ sơ lớp legacy, gộp từ Student và BookingWorkflow.members. FK class_id trỏ classYearbook; order_id trỏ yearbook_orders. Giữ đúng chữ hoa/thường của tên bảng. Một học sinh ở hai lần đặt chụp có hai dòng theo đơn để số đo/ghi chú không ghi đè lịch sử của lần khác; không ghép người chỉ vì trùng tên. Cột intake_students_snapshot trong yearbook_orders giữ danh sách ban đầu, roster hiện hành chỉ ở studentYearbook. Màn hình lớp đọc roster của đúng đơn liên kết; chỉ dùng hồ sơ class-only legacy khi lớp không có đơn liên kết, không fallback vì roster đang rỗng.

Đối chiếu nguồn: ensureWorkflow khởi tạo members từ booking.students; createLinkedCustomer tạo lớp và bản sao Student sau đó; getStudents ưu tiên workflow.members. Thiết kế gộp thay hai lần lưu bằng một nguồn: tạo/cập nhật studentYearbook theo order trước, tới bước tạo lớp thì gắn class_id vào chính các dòng đó. Giữ thời điểm tạo lớp và các gates đang có, không tạo lớp sớm chỉ để thỏa FK. Các trường request_id/request_fingerprint, liên hệ, thứ tự và member_roster_history giữ nguyên chức năng chống gửi trùng, chỉnh danh sách và truy vết.

Khi chưa có workflow, adapter có thể trả danh sách đầu vào từ intake_students_snapshot như fallback booking.students của nguồn; khi đã có workflow phải đọc roster hiện hành, kể cả mảng rỗng. Khởi tạo roster từ snapshot đúng một lần tại bước ensureWorkflow tương đương, không sao chép lại mỗi lần đọc. Luồng khôi phục đặt lại trong [bookingDraft](../../frontend/src/services/bookingDraft.ts) hiện dùng record.workflow.members, nên tiếp tục lấy roster qua DTO này, không tự chuyển sang snapshot ban đầu và làm mất các chỉnh sửa đã lưu.

### 2.2 Danh mục, kho và thuê trang phục

```mermaid
erDiagram
    costume_types o|--o{ costumes : phan_loai
    costumes ||--o{ costume_inventory : size_va_tinh_trang
    yearbook_packages ||--o{ yearbook_package_costume_types : gom_loai
    costume_types ||--o{ yearbook_package_costume_types : duoc_gom
    concepts ||--o{ concept_costume_types : gom_loai
    costume_types ||--o{ concept_costume_types : duoc_gom
    concepts ||--o{ concept_orders : duoc_dat_chup
    orders ||--o{ costume_reservations : giu_kho
    costumes ||--o{ costume_reservations : so_luong_theo_size
    rental_orders ||--o{ rental_requested_items : yeu_cau_ban_dau
    orders ||--o{ quotes : phien_ban_bao_gia
    quotes ||--o{ quote_lines : chi_tiet_gia
    rental_orders ||--o{ rental_returns : ket_qua_tra
    rental_orders ||--o{ rental_settlements : quyet_toan
    rental_settlements ||--o{ rental_settlement_charges : phi_phat_sinh
```

`Package.costumes` trong mã nguồn tham chiếu **CostumeType**, không phải Costume. Bản thiết kế giữ đúng quan hệ này qua `yearbook_package_costume_types`. Kho thực tế theo size và tình trạng nằm ở `costume_inventory`; giữ chỗ theo `costume_id + size`, chỉ sử dụng số lượng tình trạng `good`.

Đối với kỉ yếu, studentYearbook giữ chiều cao, cân nặng, size áo/quần và liên hệ của đúng lần chụp theo order_id. Lịch sử thay roster nằm trong yearbook_orders.member_roster_history. Tổng hợp nhu cầu theo size từ roster của đúng đơn và loại trang phục trong gói, không lưu một bộ tổng độc lập dễ lệch. Studio chọn mẫu thực tế rồi costume_reservations ghi order/costume/size/quantity/ngày/trạng thái. Ví dụ áo cử nhân M số lượng 20 và L số lượng 15 là hai dòng theo đơn. Học sinh thiếu size cần bổ sung/xác nhận trước khi chốt đủ trang phục; không mặc định size và không tự tạo giữ kho từ số đo.

### 2.3 Thanh toán và đối soát

```mermaid
erDiagram
    orders ||--o{ payment_requests : tao_yeu_cau
    orders ||--o{ payments : nhan_hoan_tien
    payment_requests o|--o{ payments : tra_nhieu_dot
    sepay_receipts o|--o| payments : chung_tu_provider
    payments o|--o| finance_transactions : but_toan
    finance_categories ||--o{ finance_transactions : phan_loai
    users o|--o{ payments : ghi_nhan_thu_cong
    orders o|--o{ finance_transactions : gan_don
```

Yêu cầu thanh toán khác khoản tiền đã nhận. QR hết hạn được xác định từ `expires_at`, không từ việc client đếm ngược về 0. Không tự chuyển một request thành khoản thanh toán. Một request có thể có nhiều khoản nộp thiếu; khoản chuyển thừa/không khớp phải đi qua quy tắc đối soát hiện tại.

### 2.4 Album, bàn giao và chỉnh sửa

```mermaid
erDiagram
    orders ||--o| albums : album
    albums ||--o{ album_folders : thu_muc_Drive
    albums ||--o{ album_photos : anh_theo_phien_ban
    albums ||--o{ album_selection_rounds : dot_chon
    album_selection_rounds ||--o{ album_selections : anh_da_chot
    orders ||--o{ deliveries : phien_ban_ban_giao
    deliveries ||--o{ delivery_items : danh_sach_anh
    album_photos o|--o{ delivery_items : anh_Drive
    uploaded_delivery_files o|--o{ delivery_items : anh_tai_len
    orders ||--o{ revision_requests : yeu_cau_chinh
    revision_requests ||--o{ revision_items : gop_y_tung_anh
    album_photos o|--o{ revision_items : anh_lien_quan
```

Snapshot ảnh đã chọn giữ tên, Drive ID, checksum và ghi chú tại thời điểm chốt, kể cả khi file nguồn biến mất. Bàn giao giữ phiên bản bất biến. `revision_requests` lưu cả yêu cầu chỉnh sửa kỉ yếu, vòng miễn phí concept và yêu cầu concept có phí, với các cột phân biệt rõ.

## 3. Danh mục bảng và dữ liệu

Các cột đầy đủ, nullability, PK/FK và chỉ mục nằm trong DBML. Bảng dưới giải thích mục đích và các cột nghiệp vụ chính. Cột `*_snapshot` là bản chốt, không phải đường dẫn tới cấu hình hiện tại.

### 3.1 Tài khoản và hồ sơ lớp

| Bảng | Cột chính | Quan hệ và ý nghĩa |
|---|---|---|
| `roles` | `id`, `name` | Chỉ có 0 Superadmin, 1 Admin, 3 thợ chụp, 6 khách hàng; cấm dùng lại 2/4/5 |
| `users` | `role_id`, `username`, `name`, `password_hash`, `email`, `email_verified_at`, `verification_*`, `notification_read_at`, `is_active` | `role_id` NOT NULL, FK tới roles, mỗi tài khoản đúng một vai trò. Admin tạo thợ với role 3; username unique; email chưa unique; giữ nguyên bcrypt hash |
| `classYearbook` | `class_name`, `school`, `contact_*`, `total`, `total_male`, `total_female`, `notes`, `created_by`, `access_token_hash` | 1–N với học sinh và các lần đặt kỉ yếu; token vẫn yêu cầu đăng nhập |
| `studentYearbook` | `order_id`, `class_id`, `request_id`, `request_fingerprint`, `position`, `name`, `gender`, `contact`, `height_cm`, `weight_kg`, `shirt_size`, `pants_size`, `notes` | Roster hiện hành dùng chung; có ít nhất order hoặc class. Đơn mới có order ngay, class có thể trống; legacy class-only có order NULL. Unique order/request và order/position, giữ lịch sử roster tại đơn |

### 3.2 Danh mục dịch vụ và thợ

| Bảng | Cột chính | Quan hệ và ý nghĩa |
|---|---|---|
| `costume_types` | `name`, `description` | Loại trang phục |
| `costumes` | `costume_type_id`, `name`, `description`, `image_url`, `gender`, `item_kind`, `is_rental_item`, `rental_price`, `rental_daily_price`, `rental_security_deposit` | Giữ giá thuê kỳ cũ và giá/ngày riêng; không diễn giải lại giá cũ |
| `costume_inventory` | `costume_id`, `size`, `condition`, `quantity` | Unique theo costume/size/tình trạng; gộp các dòng trùng sau đối chiếu tổng số lượng |
| `yearbook_packages` | `name`, `price_per_member`, `deposit_percent`, `deposit_hold_hours`, `duration`, `crew_ratio`, `editing_scope`, `delivery_days`, `students_per_crew`, `description`, `is_popular`, `details`, `details_version` | `details` JSON là nội dung giới thiệu, itinerary, gallery; không chứa tham chiếu nghiệp vụ cần FK |
| `yearbook_package_costume_types` | `package_id`, `costume_type_id` | N–N gói kỉ yếu và loại trang phục |
| `concepts` | `name`, `description`, `cover_url`, `story`, `style_summary`, `audience`, `setting`, `wardrobe_guidance`, `preparation`, `gallery`, `service_image_url`, `content`, `price`, `duration_minutes`, `max_people`, `retouch_quota`, `extra_photo_price`, `costume_count`, `version`, `active`, `deleted_at` | Admin CRUD toàn bộ thông tin concept và quyền lợi dịch vụ. `content` JSON giữ introduction/support/delivery/showcase/decor; gallery là ảnh giới thiệu; xóa logic giữ các tham chiếu cũ |
| `concept_costume_types` | `concept_id`, `costume_type_id` | N–N concept và loại trang phục được bao gồm, studio chuẩn bị mẫu cụ thể |
| `photographer_profiles` | `photographer_id`, `published`, `revision`, `published_content_id`, `published_revision` | Một user tối đa một hồ sơ; role 3 khi gán mới; con trỏ công khai chỉ tới nội dung cùng hồ sơ đã approved hoặc legacy_published |
| `photographer_profile_contents` | `profile_id`, `revision`, `state`, `content`, `submitted_by`, `submitted_at`, `reviewed_by`, `reviewed_at`, `review_note`, `created_at`, `updated_at` | Nhiều phiên bản; draft/pending_review/approved/rejected/legacy_published. Lưu snapshot gửi duyệt và quyết định admin, tối đa một draft và một pending trên mỗi hồ sơ |
| `photographer_portfolio_images` | `content_id`, `concept_id`, `url`, `caption`, `permitted`, `position` | Ảnh concept gắn revision nội dung; bất biến sau gửi duyệt, draft mới không thay ảnh admin đang duyệt hoặc ảnh đã công bố |
| `photographer_concepts` | `profile_id`, `concept_id` | Phân công concept tách biệt nội dung draft/public |
| `photographer_unavailability` | `photographer_id`, `start_at`, `end_at`, `note` | Bảo toàn dữ liệu chặn lịch hiện có; không khôi phục mục giao diện lịch bận đã bỏ |

### 3.3 Đơn hàng và các dòng nghiệp vụ

| Bảng | Cột chính | Quan hệ và ý nghĩa |
|---|---|---|
| `orders` | `service_type`, `client_id`, `creation_key`, `creation_fingerprint`, `contact_name`, `phone`, `note`, `version`, `created_at`, `updated_at` | Một tài khoản có nhiều đơn; unique `(client_id, service_type, creation_key)`; key NULL cho đơn cũ không có khóa |
| `yearbook_orders` | `order_id`, `service_type`, `package_id`, `class_id`, `package_snapshot`, `agreement_snapshot`, `intake_students_snapshot`, `intake_status`, `lifecycle`, `members_count`, `class_name`, `school`, `requested_start_at`, `requested_end_at`, `location`, `review_*`, `cancel*`, `member_entry_*`, `progress_*`, `member_roster_history` | Hợp nhất Booking + BookingWorkflow; snapshot học sinh ban đầu giữ nguyên, roster hiện hành ở studentYearbook; tách trạng thái duyệt ban đầu và lifecycle vận hành |
| `concept_orders` | `order_id`, `service_type`, `concept_id`, `snapshot`, `people`, `brief`, `reference_links`, `start_at`, `end_at`, `original_start_at`, `status`, `reservation_*`, `wardrobe_status`, `shot_at`, `reschedule_count`, `refund_due`, `retained` | Trỏ trực tiếp concept, giữ snapshot giá/quyền lợi lúc đặt. Người chụp/editor ở `order_crew`; số đo ở `concept_participants`; không bắt khách tự chọn stock |
| `concept_participants` | `order_id`, `position`, `size`, `height_cm`, `weight_kg` | Mỗi người một dòng; `maxPeople=1` có đúng một người sau khi hợp lệ |
| `rental_orders` | `order_id`, `service_type`, `pricing_mode`, `auto_checkout`, `policy_version`, `requested_receive_date`, `requested_return_date`, `reservation_*`, `reservation_issue`, `status`, `payment_locked_at`, `checked_out_at`, `returned_at` | Giữ đơn mới tự vào thanh toán cọc và đơn cũ theo workflow cũ |
| `rental_requested_items` | `order_id`, `costume_id`, `name_snapshot`, `size`, `quantity`, `unit_price`, `position` | Dữ liệu yêu cầu ban đầu; không ghi đè bằng báo giá sau này |
| `quotes` | `order_id`, `version`, `is_current`, `currency`, `pricing_mode`, `rental_days`, `turnaround_days`, `fee`, `deposit_required`, `deposit_kind`, `deposit_percent`, `receive_date`, `return_date`, `proposed_schedule`, `delivery_terms`, `terms`, `editing_terms`, `payment_instructions`, `proposed_by`, `proposed_at`, `accepted_by`, `accepted_at` | Dùng cho kỉ yếu/thuê; concept giữ bản chốt gói trong snapshot. Có lịch sử báo giá đầy đủ |
| `quote_lines` | `quote_id`, `position`, `label`, `costume_id`, `size`, `quantity`, `unit_price` | Dòng báo giá; costume/size có thể NULL đối với dòng dịch vụ kỉ yếu |
| `rental_returns` | `order_id`, `costume_id`, `size`, `good`, `damaged`, `lost` | Kết quả trả hàng; không tự tạo chức năng trả nhiều đợt khi nghiệp vụ hiện tại chưa có |
| `rental_settlements` | `order_id`, `version`, `is_current`, `total`, `note`, `proposed_at`, `accepted_at` | Quyết toán thuê, giữ tất cả phiên bản |
| `rental_settlement_charges` | `settlement_id`, `label`, `amount`, `position` | Dòng phí của từng quyết toán |
| `order_changes` | `order_id`, `kind`, `status`, `is_current`, `requested`, `proposed`, `price_delta`, `final_payable`, `refund_due`, `previous_lifecycle`, `terms`, `note`, `requested_by`, `proposed_by`, `accepted_by`, các mốc thời gian | Đổi/hủy kỉ yếu, gia hạn/hủy thuê; trạng thái cụ thể theo từng dịch vụ |
| `order_events` | `order_id`, `source`, `action`, `message`, `audience`, `legacy_audience`, `actor_id`, `occurred_at` | Ghép sự kiện từ Booking và Workflow nhưng giữ nguồn; audience accounting cũ đối chiếu/chuyển sang admin và giữ nhãn gốc ở legacy_audience, không khôi phục role 5 |
| `command_receipts` | `scope`, `order_id`, `actor_id`, `dedupe_key`, `fingerprint`, `action`, `created_at` | Chống thực thi lại lệnh đơn, album và catalog; mã hóa scope/key có độ dài, tránh trùng do ghép chuỗi mơ hồ |

Không lưu tổng “đã thanh toán” trong `orders` như nguồn sự thật thứ hai. Tính số đã thu/đã hoàn từ `payments`, kết hợp báo giá/settlement/snapshot hợp lệ của từng dịch vụ. Khi đổi/hủy có `final_payable`, dùng đúng điều kiện hiện hành, không lấy giá danh mục mới.

quotes/quote_lines là cách tách dữ liệu quote và mảng quote.lines đã có trong MongoDB, không bổ sung một quy trình báo giá mới. Luồng thuê autoCheckout hiện tạo automaticQuote ngay khi khách gửi đơn rồi đi tới cọc; kỉ yếu có packageAgreement tạo quote từ giá/quyền lợi khách đã đồng ý khi studio duyệt, giữ acceptedAt gốc. Các nhánh quote.propose/quote.accept thủ công vẫn tồn tại cho luồng tương ứng. Adapter phải giữ đúng nhánh đang dùng: không buộc đơn tự động qua thêm màn hình admin lập báo giá hoặc yêu cầu khách đồng ý lần nữa chỉ vì có bảng quotes.

### 3.4 Lịch và tài nguyên

| Bảng | Cột chính | Quan hệ và ý nghĩa |
|---|---|---|
| `schedules` | `order_id`, `class_id`, `yearbook_package_id`, `shoot_date`, `start_at`, `end_at`, `legacy_start_time`, `legacy_end_time`, `location`, `booked_by`, `status`, `notes`, `contract_url`, `drive_folder_*`, `concept_title` | `order_id` unique nullable; lịch cũ thiếu giờ giữ NULL và chuỗi giờ gốc, không tự tạo khung giờ giả |
| `schedule_crew` | `schedule_id`, `user_id`, `role` | Ekip thực tế gồm lead/support; tối đa một lead cho mỗi lịch, không tự giới hạn số support |
| `schedule_costumes` | `schedule_id`, `costume_id` | Giữ danh sách trang phục ở lịch cũ, kể cả khi chưa có số lượng/size |
| `order_crew` | `order_id`, `user_id`, `role`, `phase`, `start_at`, `end_at`, `expires_at` | Ekip dự kiến, người đang được giữ chỗ, người được giao và editor; nhiều phase có thể cùng tồn tại để giữ nghĩa các trường cũ |
| `costume_reservations` | `order_id`, `schedule_id`, `costume_id`, `size`, `quantity`, `receive_date`, `return_date`, `phase`, `status`, `expires_at`, `released_at`, `release_reason`, `name_snapshot`, `type_name_snapshot` | Đơn có thể NULL chỉ với giữ kho từ lịch legacy; ít nhất có đơn hoặc lịch. `phase` phân biệt intake hold, workflow, concept, rental, schedule |

`order_crew` không thay `schedule_crew`: phân công dự kiến và lịch chụp thực tế có thể khác ở giai đoạn đề xuất. Khi xác nhận, cập nhật hai phía trong cùng transaction. Giữ các assignment không nhất quán từ dữ liệu cũ để kiểm tra, không tự chọn một phía rồi làm mất bên còn lại.

`costume_reservations` là nguồn đọc thống nhất sau chuyển đổi, nhưng không cộng hai lần cùng một giữ chỗ khi `Booking.costumeHold` đã `transferred` sang workflow/schedule. Bản ghi đã chuyển giữ để đối chiếu và bị loại khỏi tính lượng giữ đang hoạt động. Chi tiết điều kiện ở mục 7.

### 3.5 Thanh toán, tài chính và provider

| Bảng | Cột chính | Quan hệ và ý nghĩa |
|---|---|---|
| `payment_requests` | `order_id`, `kind`, `reference`, `amount`, `mode`, `provider`, `bank_*`, `account_*`, `status`, `expires_at`, `created_at` | Các loại deposit/balance/extra/revision; reference unique toàn bảng sau kiểm tra xung đột |
| `payments` | `order_id`, `request_id`, `kind`, `amount`, `method`, `reference`, `source`, `provider_receipt_id`, `recorded_by`, `received_at` | Khoản thực nhận/hoàn; thủ công phải có người ghi; SePay phải có receipt; FK ghép chặn request/receipt của đơn khác |
| `finance_categories` | `name`, `type`, `is_default`, `created_by` | Loại thu/chi; admin quản lý |
| `finance_transactions` | `order_id`, `payment_id`, `class_id`, `category_id`, `type`, `amount`, `description`, `transaction_at`, `created_by`, `refund_processed`, `payment_source`, `provider_receipt_id` | Một payment tối đa một giao dịch tài chính; cho phép giao dịch độc lập không có đơn, giữ dữ liệu cũ không có payment |
| `sepay_receipts` | `mode`, `provider_transaction_id`, `bank_reference`, `gateway`, `account_number`, `content`, `code`, `amount`, `direction`, `transaction_at`, `order_id`, `status`, `reason`, `has_conflict`, `conflicts`, `payload_hash`, `resolved_by`, `resolution_note`, `resolved_at` | Receipt có thể chưa khớp đơn; `conflicts` JSON lưu các payload chứng cứ không thay thế receipt gốc |

Không tạo bảng “kế toán” hoặc quyền của kế toán. `Transaction.accountantRefunded` cũ chuyển thành `refund_processed`, bảo toàn giá trị nhưng không mang theo vai trò đã nghỉ.

### 3.6 Album, bàn giao và phản hồi

| Bảng | Cột chính | Quan hệ và ý nghĩa |
|---|---|---|
| `albums` | `order_id`, `service_type`, `title`, `public_id`, `token_hash`, `shared`, `share_expires_at`, `status`, `version`, `selection_limit`, `selection_round`, `extra_amount`, `delivery_version`, `cover_drive_id`, `skipped`, `finalized_at`, `allow_download`, `selection_history` | Một đơn chụp tối đa một album; status giữ tập giá trị riêng theo dịch vụ |
| `album_folders` | `album_id`, `drive_folder_id`, `resource_key`, `name`, `position` | Giữ metadata thư mục kỉ yếu và chuỗi ID thư mục concept |
| `album_photos` | `album_id`, `version`, `drive_id`, `drive_metadata`, `position`, `available`, `selected`, `note` | Unique album/version/Drive ID; version 0 là nguồn chọn ảnh, version dương là bản bàn giao theo cơ chế từng dịch vụ |
| `album_selection_rounds` | `album_id`, `round_no`, `extra_amount`, `finalized_at`, `snapshot` | Snapshot nguyên bản mỗi đợt chọn; kỉ yếu cũ không có header thì dựng header từ dữ liệu round có thật |
| `album_selections` | `round_id`, `photo_id`, `drive_id_snapshot`, `name_snapshot`, `note`, `checksum_snapshot`, `position` | Photo FK có thể NULL nếu nguồn không tồn tại; tên/Drive ID snapshot vẫn giữ được lịch sử |
| `uploaded_delivery_files` | `order_id`, `original_photo_id`, `uploaded_by`, `upload_key`, `sha256`, `name`, `width`, `height`, `bytes`, `deleted_at` | File kỉ yếu tải lên; unique order/upload key; việc xóa logic không xóa chứng từ bàn giao cũ |
| `deliveries` | `order_id`, `version`, `delivery_url`, `delivered_by`, `delivered_at`, `accepted_at` | Unique order/version; URL có thể tồn tại với bộ ảnh rỗng ở bản legacy |
| `delivery_items` | `delivery_id`, `album_photo_id`, `uploaded_file_id`, `position` | Mỗi dòng chỉ chọn một nguồn Drive hoặc upload; file có thể thuộc nhiều phiên bản |
| `revision_requests` | `order_id`, `delivery_version`, `kind`, `round_no`, `note`, `status`, `amount`, `terms`, `payment_request_id`, `requested_by`, `requested_at`, `resolved_at` | Phân biệt yearbook/free/paid; giữ NULL delivery_version cho revision legacy chưa ghi phiên bản |
| `revision_items` | `revision_id`, `album_photo_id`, `note`, `resolved`, `position` | Các góp ý trên ảnh concept; kỉ yếu có thể chỉ có ghi chú ở header |
| `feedback` | `order_id`, `class_id`, `phone`, `crew_rating`, `crew_description`, `album_rating`, `album_description`, `rating`, `comment`, `content`, `suggestion`, `is_read`, `submitted_at` | Unique order nullable; gồm feedback kỉ yếu, feedback thuê nhúng và feedback lớp legacy; không thêm chức năng đánh giá concept chưa có |

Các tham chiếu ảnh phải thuộc đúng đơn, album và phiên bản. Những điều kiện nhiều bảng này cần kiểm tra trong transaction ứng dụng, không coi một FK đơn lẻ là đủ.

### 3.7 Tác vụ nền và chuyển đổi

| Bảng | Cột chính | Quan hệ và ý nghĩa |
|---|---|---|
| `email_outbox` | `dedupe_key`, `kind`, `user_id`, `order_id`, `payment_reference`, `recipient`, `mode`, `payload`, `status`, `attempts`, `delivery_uncertain`, `next_attempt_at`, `lease_token`, `locked_until`, `first_attempt_at`, `provider_id`, `last_error`, `sent_at`, `test_message` | Lưu cùng transaction nghiệp vụ; giữ key provider, lần thử và cửa sổ gốc. Migration 004 thêm `service_approved`/`photos_delivered`; 005 thêm `schedule_confirmed`/`order_changed`/`order_cancelled`; xem ADR-050/051 |
| `background_operations` | `order_id`, `actor_id`, `command_key`, `fingerprint`, `command`, `payload`, `namespace`, `status`, `attempts`, `active`, `next_attempt_at`, `lease_token`, `locked_until`, `message`, `completed_at` | Unique actor/key và tối đa một active operation trên mỗi đơn chụp |
| `job_runtime` | `id`, `mode`, `namespace`, `worker_heartbeat_at`, `worker_id`, `updated_at` | Runtime barrier API/worker; namespace được thiết kế lại theo MySQL database, không tái dùng nhầm queue MongoDB |
| `resource_locks` | `name`, `version`, `updated_at` | Một hàng `studio-resources`; `SELECT ... FOR UPDATE` để giữ cùng mức tuần tự hóa tài nguyên hiện tại |
| `legacy_id_map` | `source_collection`, `source_id`, `source_path`, `target_table`, `target_id` | Bao gồm ID root và embedded payment/member/event/photo; một ID nguồn có thể sinh nhiều bảng đích |
| `seed_markers` | `marker_key`, `payload`, `completed_at` | Lưu marker seed đã hoàn tất từ nguồn thực tế; không seed lại tài khoản bị xóa |

## 4. Ánh xạ 30 model hiện tại

| Model MongoDB | Bảng MySQL đích |
|---|---|
| `User` | `users`, `roles`; mảng roles nguồn chuyển thành role_id đơn sau khi xác minh mỗi tài khoản có đúng một vai trò hợp lệ |
| `AccountRequest` | Không chuyển thành bảng nghiệp vụ đích: admin tạo thợ trực tiếp. Lịch sử cũ nằm trong bản sao lưu có kiểm soát; không tạo user từ yêu cầu pending/rejected. User đã tồn tại chuyển qua model User bình thường |
| `Customer` | `classYearbook` |
| `Student` | `studentYearbook`; Student đã liên kết member được map vào cùng dòng roster qua ID nguồn rõ ràng, không tạo bản sao. Student class-only vẫn được giữ; các mảng gán trang phục cá nhân giữ trong bản sao lưu nguồn |
| `Season` | Không chuyển thành bảng nghiệp vụ đích theo yêu cầu chưa dùng mùa vụ. Dữ liệu nguồn và các tham chiếu mùa vụ cũ giữ trong bản sao lưu có kiểm soát; không tạo khóa ngoại mùa vụ ở schema đích |
| `Category` | `finance_categories` |
| `CostumeType` | `costume_types` |
| `Costume` | `costumes`, `costume_inventory` |
| `Package` | `yearbook_packages`, `yearbook_package_costume_types` |
| `Concept` | `concepts` |
| `ConceptPackage` | Gộp dữ liệu giá/quyền lợi và nội dung dịch vụ vào `concepts`; loại trang phục sang `concept_costume_types`. Map ID gói cũ sang concept đích qua legacy_id_map. Nhiều gói khác nhau của cùng concept phải đối chiếu trước khi chọn bộ thông tin hiện hành |
| `ConceptSettings` | Không chuyển thành bảng đích. Rule giờ/slot/buffer/horizon/ngày nghỉ lấy cấu hình cố định ở mục 1.2; dữ liệu nguồn giữ trong bản sao lưu để truy vết. DTO settings phục vụ luồng hiện tại được dựng từ cấu hình cố định |
| `PhotographerProfile` | `photographer_profiles`, `photographer_profile_contents`, `photographer_portfolio_images`, `photographer_concepts` |
| `PhotographerUnavailability` | `photographer_unavailability` |
| `Booking` | `orders`, `yearbook_orders`, `costume_reservations`, `order_events`; students ban đầu sang yearbook_orders.intake_students_snapshot |
| `BookingWorkflow` | Bổ sung `yearbook_orders`, `studentYearbook`, `quotes`, `quote_lines`, `order_crew`, `costume_reservations`, `payment_requests`, `payments`, `deliveries`, `delivery_items`, `revision_requests`, `order_changes`, `order_events`, `command_receipts`; memberRosterHistory giữ snapshot; members cùng Student liên kết gộp đúng ID, dữ liệu thành viên theo đơn là nguồn hiện hành |
| `ConceptOrder` | `orders`, `concept_orders`, `concept_participants`, `order_crew`, `costume_reservations`, `payment_requests`, `payments`, `order_events`, `command_receipts` |
| `RentalOrder` | `orders`, `rental_orders`, `rental_requested_items`, `quotes`, `quote_lines`, `costume_reservations`, `payment_requests`, `payments`, `rental_returns`, `rental_settlements`, `rental_settlement_charges`, `order_changes`, `order_events`, `command_receipts`, `feedback` |
| `Schedule` | `schedules`, `schedule_crew`, `schedule_costumes`, `costume_reservations` |
| `Transaction` | `finance_transactions` |
| `SePayReceipt` | `sepay_receipts` |
| `BookingAlbum` | `albums`, `album_folders`, `album_selection_rounds`, `command_receipts`; các history/skipped giữ nguyên |
| `BookingAlbumPhoto` | `album_photos` |
| `BookingAlbumSelection` | `album_selection_rounds`, `album_selections` |
| `BookingDeliveryPhoto` | `uploaded_delivery_files`, `delivery_items`; `publishedVersions` đối chiếu với deliveries |
| `ConceptAlbum` | `albums`, `album_folders`, `album_selection_rounds`, `album_selections`, `deliveries`, `delivery_items`, `revision_requests`, `revision_items`, `command_receipts` |
| `ConceptPhoto` | `album_photos` |
| `Feedback` | `feedback`; đối chiếu snapshot feedback trong workflow để không nhân đôi |
| `EmailOutbox` | `email_outbox` |
| `BackgroundOperation` | `background_operations` |

Ngoài model: `backgroundjobruntime` → `job_runtime`; `resourcelocks` → `resource_locks`; `conceptcatalogcommands` → `command_receipts` scope catalog. Marker seed cần tìm theo metadata thực tế trước khi chuyển; không giả định chỉ có 30 collection. Bản thiết kế này không đọc dữ liệu hay credential đang chạy để kiểm kê collection.

## 5. Những quan hệ cần giữ đúng nghĩa

| Quan hệ | Lực lượng | Ràng buộc |
|---|---|---|
| Role–User | 1–N | `users.role_id` NOT NULL, FK tới `roles.id`; không unique role_id vì nhiều tài khoản có thể cùng vai trò |
| User–Order | 1–N | `orders.client_id` NOT NULL |
| Order–Service detail | 1–1 loại trừ | PK con bằng order ID, FK ghép `(order_id, service_type)` và CHECK loại cố định; ứng dụng bảo đảm có chi tiết |
| Concept–Concept order | 1–N | `concept_orders.concept_id` NOT NULL; không có package_id của concept, đơn giữ snapshot độc lập với danh mục hiện tại |
| Concept–Costume type | N–N | PK `(concept_id, costume_type_id)` trong `concept_costume_types` |
| Class–Yearbook order | 1–N | `yearbook_orders.class_id` nullable trước khi có hồ sơ lớp |
| Yearbook order–Student roster | 1–N | studentYearbook.order_id; legacy có thể NULL. Mỗi dòng thuộc tối đa một đơn; cùng người ở đơn khác là dòng riêng, không dùng chung số đo hiện hành |
| Class–Student roster | 1–N | studentYearbook.class_id nullable trước khi có lớp; khi có cả order/class, FK ghép trỏ cùng cặp ở yearbook_orders |
| Order–Schedule | 0..1–0..1 | `schedules.order_id` unique nullable; lịch legacy có thể chưa gắn đơn |
| Schedule–User | N–N | `schedule_crew`, tối đa một lead |
| Order–Quote | 1–N | Unique order/version, tối đa một current; không xóa bản được thay thế |
| Costume–Inventory | 1–N | Unique costume/size/condition |
| Order–Costume | N–N theo thời gian | `costume_reservations`, tổng giữ hợp lệ không vượt kho good |
| Order–Payment request | 1–N | Reference unique, deadline bất biến qua reload |
| Payment request–Payment | 1–N | Request có thể nhận nhiều phần; request và payment phải cùng order |
| SePay receipt–Payment | 1–0..1 | `payments.provider_receipt_id` unique; một chuyển khoản không ghi tiền cho hai đơn |
| Payment–Finance transaction | 1–0..1 | `finance_transactions.payment_id` unique; chưa tồn tại là trạng thái cần đối chiếu khi nguồn yêu cầu bút toán |
| Order–Album | 1–0..1 | `albums.order_id` unique; chỉ yearbook/concept |
| Album–Photo | 1–N | Unique album/version/Drive ID |
| Order–Delivery | 1–N | Unique order/version, bàn giao đã ghi nhận không bị đồng bộ đè |
| Delivery–File | N–N | `delivery_items` XOR một trong hai loại file |
| User–Photographer profile | 1–0..1 | Profile user unique; draft/public tách biệt |
| Photographer profile–Content revision | 1–N | Unique profile/revision; tối đa một draft và một pending_review qua generated unique nullable |
| Profile–Public content | 0..1–0..1 | FK ghép `(published_content_id, id)` → `photographer_profile_contents(id, profile_id)` chặn trỏ nhầm hồ sơ; service kiểm tra approved/legacy_published |
| Admin–Content decision | 1–N | reviewed_by trỏ users, role 0/1 active được kiểm tra tại API; ghi người/thời điểm/lý do vào đúng revision |
| Order–Background operation | 1–N | Tối đa một active; lịch sử failed/succeeded không bị unique active=false chặn |

## 6. Cấu trúc snapshot và lịch sử

JSON được dùng khi dữ liệu là nội dung biên tập hoặc chứng cứ lịch sử, không phải quan hệ cần điều phối trực tiếp:

- `yearbook_orders.package_snapshot` và `agreement_snapshot`: giữ nguyên tên, giá, quyền lợi, phiên bản, terms/editingTerms và thời điểm đồng ý. Các ID danh mục bên trong là chứng cứ lịch sử, không bị xóa dây chuyền khi sửa danh mục.
- `concept_orders.snapshot`: giữ nguyên tên, phiên bản, giá, thời lượng, số người, quota ảnh, phí phát sinh, số lượng/loại trang phục và nội dung dịch vụ lúc đặt. Đơn cũ giữ nguyên snapshot gói đã đặt; việc gộp danh mục không diễn giải lại số tiền/quyền lợi theo giá concept hiện tại.
- `quotes.terms`, `editing_terms`, `payment_instructions`, `proposed_schedule`, `delivery_terms`: giữ lịch đề xuất và chỉ dẫn thanh toán của đúng phiên bản.
- `yearbook_orders.member_roster_history`: lưu từng phiên bản danh sách với người thay đổi và mốc thời gian. Danh sách đang làm việc vẫn là bảng quan hệ.
- `yearbook_orders.intake_students_snapshot`: mảng Booking.students ban đầu, gồm ID nguồn nếu có, thứ tự, liên hệ, số đo, size và ghi chú. Giữ nguyên sau khi gửi đơn; đầu vào chưa có học sinh là mảng rỗng, không tự bù bằng roster hiện hành. JSON phải được validate cấu trúc ở API/migration; các ID bên trong là chứng cứ nguồn, không phải FK đang hoạt động. Tương thích DTO ánh xạ tên trường từ snapshot khi cần đọc dữ liệu ban đầu.
- `order_changes.requested/proposed`: payload đề nghị đổi/hủy không bị mất trường legacy; status, giá và actor vẫn là cột riêng.
- Metadata Drive, receipt conflicts, email payload và operation payload: không chuẩn hóa từng thuộc tính tùy biến từ provider.
- Nội dung portfolio theo revision: chỉ nội dung chữ/approach/audience/milestones nằm trong JSON; ảnh và concept tham chiếu có bảng FK riêng. Content và ảnh của pending_review/approved/rejected/legacy_published là snapshot bất biến; quyết định duyệt nằm ở metadata, draft mới là revision khác.

Không chuyển toàn bộ document đơn hàng thành JSON. Không xóa trường nguồn chưa có đích trước khi có báo cáo đối chiếu. Các cột JSON cần được định nghĩa kiểu payload trong TypeScript và validate ở API khi triển khai.

## 7. Ràng buộc cần hiện thực trong migration và service

### 7.1 Ràng buộc tại database

DBML là đầu vào thiết kế. Migration SQL phải bổ sung các CHECK/index sau và kiểm tra trên MySQL thật:

1. `roles.id IN (0,1,3,6)` và `users.role_id NOT NULL` tham chiếu `roles.id`; mỗi tài khoản đúng một vai trò. Không tự đưa tài khoản role 2/4/5 vào vai trò mới. Tài khoản thợ được admin tạo trực tiếp với role 3; không có yêu cầu đăng ký thợ trong schema đích.
2. Các subtype dùng CHECK `service_type` cố định và FK ghép tới `orders(id, service_type)`. `albums.service_type` chỉ nhận yearbook/concept. Bản thân FK không bắt một parent phải có child; tạo đơn + child trong một transaction.
3. Tiền không âm ở giá/phí/tổng; payment/request/receipt amount > 0; `price_delta` có thể âm; inventory/return counts là số nguyên không âm; reservation/item quantity > 0. Từng API giữ giới hạn hiện tại và lỗi tiếng Việt cụ thể.
4. Ngày trả >= ngày nhận; khoảng giờ kết thúc > bắt đầu khi có đủ giờ; số đo concept cao 30–250 cm, nặng 1–350 kg; intake kỉ yếu cao 1–250 cm, nặng 1–500 kg. Student/member legacy chỉ áp dụng miền đang có ở nguồn, không ép mọi người theo quy tắc concept.
5. Unique `(mode, provider_transaction_id)` và `(mode, gateway, account_number, bank_reference)` cho receipt. `bank_reference` thiếu giữ NULL. Chuỗi rỗng và va chạm phải báo kiểm tra thay vì sửa mã provider tùy ý.
6. `payment_requests.reference` unique toàn hệ thống sau preflight. Đơn cũ từ các dịch vụ có reference trùng nhau là blocker cần đối soát; không tự thêm prefix làm QR/ngân hàng cũ mất liên kết.
7. FK ghép `payments(request_id, order_id)` → `payment_requests(id, order_id)` và `payments(provider_receipt_id, order_id)` → `sepay_receipts(id, order_id)`; khi receipt được gắn vào payment, receipt phải có order tương ứng. `finance_transactions(payment_id, order_id)` → `payments(id, order_id)` và CHECK có payment thì phải có order.
8. Cột sinh nullable để tạo unique có điều kiện: `background_operations.active_order_id = CASE WHEN active THEN order_id ELSE NULL END`, unique active_order_id; tương tự `quotes.current_order_id`, `rental_settlements.current_order_id`, `order_changes.current_order_id`, `schedule_crew.lead_schedule_id`. Không dùng unique `(order_id, active)` vì sẽ chặn nhiều bản ghi lịch sử inactive.
9. `delivery_items` có đúng một trong `album_photo_id` hoặc `uploaded_file_id`. `costume_reservations` có ít nhất một trong order/schedule, cho phép cả hai khi là cùng đơn. Manual payment cần actor; SePay payment cần receipt. Payment có receipt chỉ được áp dụng một lần, kể cả retry qua webhook ID khác.
10. Mọi FK trỏ tới PK hoặc UNIQUE đầy đủ, cùng kiểu/collation. Các bảng con được index theo truy vấn thực tế, không phụ thuộc FK tới một index không unique.
11. Username unique phải chọn collation sau khi kiểm tra dữ liệu và cách so sánh đăng nhập hiện tại; chưa tự áp quy tắc bỏ dấu hoặc chữ hoa/chữ thường. Email chưa unique. Key/token/reference/Drive ID dùng binary collation để không vô tình gộp hai chuỗi khác nhau.
12. Các status/phase/kind dạng `varchar` trong DBML phải có CHECK theo tập giá trị của nguồn; một số tập dùng chung nhiều dịch vụ cần kiểm tra chéo với service trong ứng dụng. Không đổi tất cả về một enum trạng thái chung.
13. Các trường dịch vụ trong `concepts`: giá >= 1.000 VND, thời lượng 30–600 phút, max_people 1–100, retouch_quota 1–500, extra_photo_price >= 1 VND, costume_count 0–100; số đếm và version nguyên. Giữ giới hạn độ dài/định dạng nội dung tại API. Concept bị xóa logic phải active=false và có deleted_at; FK lịch sử không xóa dây chuyền.
14. Portfolio: state chỉ nhận draft/pending_review/approved/rejected/legacy_published. Unique `(profile_id, revision)`; cột sinh nullable draft_profile_id và pending_profile_id UNIQUE chỉ giới hạn dòng ở trạng thái tương ứng, không unique `(profile_id, state)` vì sẽ chặn lịch sử approved/rejected. Pending_review/approved/rejected mới phải có submitted_by/submitted_at; approved/rejected phải có reviewed_by/reviewed_at, rejected bắt buộc lý do. Legacy_published là dấu nguồn migration, không được tạo qua API thường hoặc giả metadata admin. Khi published=true phải có published_content_id; FK ghép bảo đảm cùng profile, service bảo đảm trạng thái được phép và published_revision khớp revision của con trỏ. Tạo profile trước với published=false/con trỏ NULL, rồi tạo content và cập nhật con trỏ trong transaction, không tắt FK để nạp quan hệ vòng.
15. studentYearbook có CHECK order_id IS NOT NULL OR class_id IS NOT NULL. FK đơn tới yearbook_orders tồn tại cả khi class NULL; FK class tới classYearbook bảo vệ hồ sơ legacy; FK ghép (order_id,class_id) tới UNIQUE yearbook_orders(order_id,class_id) chặn liên kết khác lớp khi cả hai có giá trị. Request ID khi có phải thuộc một order, unique trong order; unique order/position cho thứ tự roster. Tên trùng không phải lỗi unique. Notes dùng TEXT để giữ ghi chú legacy, API roster mới vẫn áp dụng giới hạn hiện hành. Timestamp không có ở nguồn giữ NULL; tạo/sửa mới ghi thời điểm thật.

### 7.2 Ràng buộc trong transaction ứng dụng

- **Giữ kho và chống trùng lịch:** khóa hàng `resource_locks.name='studio-resources'` bằng `FOR UPDATE` trước khi đọc lượng giữ và ghi giữ mới. Đây là cách tương đương khóa tài nguyên chung hiện tại. Mọi đường ghi kho/lịch/hold, cả thao tác admin, phải tham gia cùng cơ chế.
- **Kho khả dụng:** tổng kho `good` theo costume/size trừ các hold còn hiệu lực và reservation đã xác nhận trong khoảng ngày giao nhau. `temporary/held` chỉ tính khi chưa hết hạn; `released/expired/transferred` không tính là hold mới. Reservation đã chuyển sang schedule chỉ tính một nguồn. Giữ đúng turnaround và quy tắc trả của phiên bản báo giá, không chỉ so ngày lấy/trả đơn giản.
- **Lịch chụp:** so trùng khoảng giờ, buffer studio và unavailability theo quy tắc hiện tại. Ekip support được kiểm tra như lead. Dữ liệu legacy chưa đủ giờ phải được rà soát trước khi xác nhận lịch mới có thể xung đột; không coi thiếu giờ là rảnh.
- **Thời gian báo trước concept:** khi khách chọn ngày/tạo đơn mới hoặc chọn ngày khác trong thao tác đổi lịch, yêu cầu ngày chụp theo Asia/Ho_Chi_Minh >= ngày hiện tại cùng múi giờ + 3 ngày lịch. Frontend vô hiệu hóa ngày quá sớm; API availability và API ghi phải kiểm tra lại trên thời gian server hiện tại. Không thay bằng Date.now()+72 giờ hoặc phép cộng timestamp 3×24 giờ. Những rule giờ mở/đóng, slot, thời lượng, buffer và giới hạn đặt trước tối đa vẫn áp dụng. Không dùng rule mới để hủy đơn/hold đã được tiếp nhận còn hiệu lực, từ chối webhook/cọc đúng hạn hoặc chặn xác nhận/bàn giao khi ngày chụp đến gần; helper dùng chung cần phân biệt ngữ cảnh tạo/chọn ngày mới với xử lý đơn hiện có. Thao tác admin xử lý đơn hiện có giữ gates cũ.
- **Cấu trúc chi tiết:** concept phải có một photographer được chọn, tối đa một editor; gói kỉ yếu/concept và số người phải khớp snapshot của từng dịch vụ, participant count phải hợp lệ theo quyền lợi đã chốt. Concept max_people=1 có đúng một người, không có dropdown số người. Lead và support không được trùng nhau. Các phase hold/resource/assigned có thể nhắc lại cùng user để giữ nguồn nhưng kiểm tra xung đột tính một lần trên mỗi đơn/khoảng thời gian. Roster studentYearbook đọc/ghi theo đúng order và lớp liên kết, không dùng dòng của đơn khác làm hồ sơ chung để cập nhật chéo. Các điều kiện về quyền lợi và trạng thái vẫn cần service kiểm tra ngoài FK.
- **Roster kỉ yếu gộp:** tạo/cập nhật học sinh theo order_id ngay cả khi chưa có class_id; kiểm tra owner, memberEntry, lifecycle, sĩ số, expectedVersion và request fingerprint như hiện tại. Khi tạo lớp, cập nhật yearbook_orders.class_id trước rồi gắn class_id cho roster của đúng order trong cùng transaction. Sửa/thay/xóa roster lưu bản trước vào member_roster_history và cập nhật tổng sĩ số liên quan trong cùng giao dịch; không tạo/xóa bản sao học sinh ở một bảng khác. Màn hình lớp chỉ fallback class-only khi không có đơn liên kết, giữ roster rỗng nếu đơn hiện hành chưa có học sinh.
- **Xác nhận:** kiểm tra tiền, tồn kho và ekip rồi ghi payment/schedule/reservation/state/outbox cùng transaction. Quy tắc thanh toán của từng dịch vụ được giữ nguyên.
- **Webhook SePay:** kiểm tra chữ ký, ghi hoặc đọc receipt unique, khóa request/order, đối chiếu trạng thái, hạn và số tiền, rồi ghi payment và finance transaction. Receipt trùng payload là retry; khác payload là conflict cần review. Tiền đến sau expiry vẫn ghi nhận chứng cứ để đối soát theo luồng cũ, không tự gia hạn QR hoặc tự xác nhận lịch.
- **Hoàn tiền:** `refund_due` là nghĩa vụ còn phải xử lý, không phải bằng chứng đã hoàn. Chỉ ghi payment kind refund sau thao tác hợp lệ của admin/provider. Không trừ dư nợ hai lần vì vừa có refund_due vừa có refund payment.
- **Đơn thuê mới:** fee = đơn giá/ngày × số lượng × số ngày thuê gồm cả hai đầu. Advance = `CEIL(fee × 30 / 100)`, còn lại fee − advance. Không cộng advance vào fee. Đơn security cũ giữ cọc bảo đảm, điều kiện hoàn và tổng tiền theo snapshot. Không yêu cầu cấu hình security deposit cho đơn mới.
- **Trạng thái kỉ yếu:** trạng thái hiển thị “Đang chụp” chỉ trong lịch xác nhận `[start_at,end_at)` theo giờ Việt Nam. Trước đó “Đã chốt lịch”, sau đó “Đang hậu kỳ”; hủy/từ chối và đã bàn giao/hoàn thành có ưu tiên. Quote đề xuất không kích hoạt trạng thái. Không cần cron ghi lại mỗi ranh giới thời gian.
- **Quyền:** FK tới user không chứng minh role. Kiểm tra tài khoản active, quyền 0/1/3/6 và assignment hiện tại ở từng API/worker; token chia sẻ/intake chỉ bổ sung quyền sau đăng nhập. Photographer chỉ đọc/làm đơn được giao.
- **Tạo tài khoản thợ:** chỉ admin có quyền quản lý tài khoản (0/1) được tạo; validate dữ liệu, băm mật khẩu và ghi user với `role_id=3`. Không có API khách tự yêu cầu cấp tài khoản thợ trong thiết kế đích. Tài khoản đã có một vai trò hợp lệ được giữ đúng vai trò đó, không tạo thêm tài khoản từ dữ liệu yêu cầu cũ.
- **Một vai trò mỗi tài khoản:** persistence lưu role_id bắt buộc; adapter có thể tiếp tục cung cấp DTO/token/session roles=[role_id] cho các điểm gọi hiện có. Các API tạo/sửa có payload mảng cũ chỉ được chấp nhận đúng một vai trò hợp lệ, không tự chọn phần tử đầu hay vai trò cao nhất. Chỉ sửa điểm đọc/ghi cần thiết và bộ chọn một vai trò, không viết lại auth hay đổi quyền nghiệp vụ chỉ để theo tên cột DB.
- **CRUD concept:** chỉ admin active 0/1 được tạo/sửa/xóa concept và quản lý loại trang phục đi kèm; kiểm tra tại API, không chỉ ẩn nút. Admin xem được cả concept đang ẩn/đã xóa. Khách đã đăng nhập chỉ được khám phá/đặt concept active=true và deleted_at=NULL. Sửa nội dung, giá, quyền lợi và liên kết loại trang phục trong một transaction có expectedVersion; không sửa snapshot hay số tiền của đơn cũ. Xóa là xóa logic (active=false, deleted_at được đặt, tăng version), chặn đặt mới và giữ các đơn/portfolio/lịch sử đã tham chiếu; không cascade. Kiểm tra lại trạng thái/version trước khi tạo đơn để xử lý việc admin sửa/xóa trong lúc khách đặt. Quy tắc bảo lưu/xác nhận các đơn đã tạo vẫn theo snapshot và workflow hiện tại. Hồ sơ cá nhân thợ và giờ studio vẫn ở các khu vực riêng.
- **Album:** ghi snapshot ảnh và operation succeeded trong cùng transaction; kiểm tra version, lease và quyền lại sau khi tải Drive bên ngoài transaction. Ảnh đã bàn giao không bị thay bằng kết quả đồng bộ mới. Các item phải thuộc cùng đơn và đúng phiên bản.
- **Portfolio:** chỉ chủ hồ sơ lưu draft/gửi duyệt; chỉ admin active 0/1 duyệt/từ chối đúng snapshot đang pending. Approve cập nhật metadata và con trỏ công khai cùng transaction; reject giữ public cũ và bắt buộc lý do. Chặn self-publish trực tiếp và mọi đường cập nhật published/content có thể vượt duyệt, kể cả endpoint publish cũ và helper admin cũ. Không trả thông báo đã công khai khi chỉ mới gửi duyệt. Đọc công khai dùng đúng published_content_id; draft/pending media chỉ owner/admin có quyền, cleanup giữ file đang được snapshot tham chiếu. Không đổi assignment concept khi lưu/duyệt nội dung.
- **Outbox/worker:** enqueue sau commit, dispatcher khôi phục khoảng trống commit–enqueue. Giữ key Resend, attempts và first_attempt_at/cửa sổ gốc. Redis không thay thế bản ghi durable hay barrier mode/namespace. Không tự đổi provider Test, email thật hoặc mode background jobs khi chuyển DB.

Các FK chéo đơn/phiên bản ở album, order–schedule–reservation và revision–payment cần kiểm tra tại service cùng khóa/version phù hợp. Student roster đã có FK ghép chống sai lớp khi cả order/class hiện diện; service phải gắn lớp cho roster cùng transaction với tạo/liên kết lớp, đồng thời giữ điều kiện chỉnh danh sách và version của workflow. Không được xem các quan hệ chưa được kiểm tra là đã được database bảo vệ.

## 8. Chỉ mục theo màn hình và tác vụ

| Truy vấn | Chỉ mục chính |
|---|---|
| Đơn của tôi | `orders(client_id, created_at, id)`; join subtype theo PK |
| Danh sách staff gộp concept/kỉ yếu | `orders(service_type, created_at, id)` + status/lifecycle ở subtype; phân trang tại server sau áp quyền |
| Lịch cá nhân theo khoảng ngày | `schedule_crew(user_id, schedule_id)` + `schedules(start_at, end_at, status)`; tải đủ grid 42 ngày |
| Hold ekip | `order_crew(user_id, phase, start_at, end_at, expires_at)` |
| Hold kho | `costume_reservations(costume_id, size, status, receive_date, return_date, expires_at)` |
| Dashboard user growth | `users(created_at)`; so kỳ theo thời gian đã trôi qua trong tháng Việt Nam |
| Danh sách tài khoản và người phụ trách | `users(role_id, is_active)`; người phụ trách chỉ vai trò 0/1 đang hoạt động |
| Danh mục concept khách được đặt | `concepts(active, deleted_at)`; đọc giá/quyền lợi trực tiếp từ concept, không JOIN gói concept |
| Admin duyệt portfolio | `photographer_profile_contents(state, submitted_at)`; hồ sơ/lịch sử theo profile_id, revision; bản công khai đọc bằng published_content_id |
| Thu tiền theo khoảng ngày/tháng | `finance_transactions(transaction_at, type)`; chỉ các metric được phép hiển thị |
| Danh sách lớp | `classYearbook(created_at)`; search tên/trường cần đối chiếu hành vi tiếng Việt trước khi chọn FULLTEXT |
| Ảnh album | `album_photos(album_id, version, position)` và unique album/version/Drive ID |
| Outbox/operation dispatcher | `(status, next_attempt_at, locked_until)`; operation thêm namespace |
| Expiry đơn thuê | `rental_orders(auto_checkout, status, reservation_expires_at)` |

Chỉ mục trong DBML là thiết kế ban đầu. Khi có SQL và dữ liệu bản sao, dùng EXPLAIN để điều chỉnh. Chỉ mục không tự chứng minh thời gian phản hồi và không bảo đảm chống trùng khoảng thời gian.

## 9. Thứ tự chuyển đổi sau khi triển khai được cho phép

1. **Kiểm kê và sao lưu:** liệt kê collection thực tế, dangling refs, số bản ghi, tổng tiền theo dịch vụ, unique key bị trùng, roles đã nghỉ và marker seed. Sao lưu có thể phục hồi; giữ cấu hình hiện tại.
2. **Tạo MySQL riêng:** dựng migration/schema trên database cô lập, không trỏ API đang chạy vào đó. Kiểm tra FK/CHECK/generated unique trên MySQL 8.4 thật.
3. **Chuyển dữ liệu tham chiếu:** roles đang hoạt động, tài khoản, lớp, học sinh, danh mục, hồ sơ thợ. Chuyển mảng roles thành role_id chỉ khi tài khoản có đúng một vai trò hợp lệ; trường hợp thiếu/nhiều vai trò hoặc role đã nghỉ phải được đối chiếu riêng trước khi nạp. Bỏ luồng yêu cầu cấp tài khoản và mùa vụ trong schema đích; giữ AccountRequest, Season cùng các tham chiếu nguồn cũ ở bản sao lưu có kiểm soát để truy vết nếu cần. Không tự tạo user từ request cũ, không chuyển `sourceAccountRequest` hoặc liên kết mùa vụ thành khóa ngoại ở schema đích; không tắt FK để bỏ qua lỗi.

    Không tạo bảng từ ConceptSettings. Giữ cấu hình nguồn trong bản sao lưu; service đích dùng bộ rule cố định ở mục 1.2 và adapter giữ DTO settings cho luồng đọc hiện có. Không tự thêm cấu hình runtime hoặc màn hình chỉnh sửa thay cho bảng đã bỏ.

    Hồ sơ portfolio đã công khai chuyển thành revision legacy_published và con trỏ công khai, không giả dữ liệu duyệt. Draft nguồn chuyển thành draft riêng nếu có thay đổi; nếu cùng revision và nội dung giống bản public thì có thể dùng public làm điểm bắt đầu editor thay vì tạo hai bản trùng khóa. Cùng revision nhưng nội dung khác nhau phải báo đối chiếu. Giữ nguồn của revision/timestamp cũ, không đặt thời điểm duyệt giả. Nạp header với con trỏ NULL trước, rồi nội dung/ảnh và cập nhật cờ/con trỏ public đúng trạng thái nguồn trong transaction.

    Gộp Concept và bộ thông tin ConceptPackage được xác định cho concept thành một dòng concepts. Giữ coverUrl và imageUrl dịch vụ riêng; tên concept là danh tính danh mục, tên gói cũ vẫn được bảo toàn trong snapshot đơn và bản sao lưu nguồn. Map cả ID concept/gói cũ sang concept đích. Nếu không có gói, có nhiều gói khác giá/quyền lợi hoặc trạng thái khác nhau, phải xác định bộ thông tin hiện hành trước khi nạp; không tự lấy gói đầu tiên hoặc bỏ các dữ liệu còn lại. Loại trang phục đi kèm lấy từ bộ thông tin đã chọn, không union các gói làm tăng quyền lợi.
4. **Chuyển đơn:** mỗi Booking/ConceptOrder/RentalOrder thành một orders row. BookingWorkflow ghép vào Booking qua ID, không tạo đơn thứ hai. Booking chưa có workflow giữ NULL ở lifecycle/workflow-only fields. Ghi `legacy_id_map` cho từng nguồn và từng bảng đích.

    Đơn concept dùng concept_id đích và giữ nguyên snapshot gói đã đặt, kể cả khi giá/quyền lợi khác concept hiện hành. ID gói cũ map qua adapter; request packageId, response catalog, URL và draft có thể giữ nguyên hợp đồng cũ bằng projection từ concepts. Không tự bỏ/đổi thứ tự màn hình xem dịch vụ, chọn lịch, chọn thợ, chuẩn bị và review vì gộp bảng. Quyền CRUD concept admin theo yêu cầu đã chốt; không tự thiết kế lại màn hình quản lý hoặc sửa luồng kỉ yếu/bỏ gói kỉ yếu.
5. **Chuyển chi tiết:** roster/intake, snapshot, các phiên bản báo giá, change/settlement, sự kiện và command receipts. Current và history trùng version được đối chiếu nội dung trước khi hợp nhất; khác nội dung phải báo xung đột.

    Mỗi workflow member tạo một dòng studentYearbook theo order; nếu có member.student trỏ đúng lớp thì Student nguồn map cùng dòng đó, không insert bản sao. Ưu tiên dữ liệu member như API lớp hiện tại, kể cả trường trống; không chép contact vào notes. Student không có member liên kết vẫn giữ bản class-only để bảo toàn dữ liệu nguồn, nhưng không tự thêm vào roster của đơn. Nếu cùng Student được nhiều member/đơn tham chiếu, dùng source_path có ngữ cảnh order/member trong legacy_id_map và báo các yêu cầu ID cũ mơ hồ; không ép một dòng phục vụ nhiều đơn hoặc ghép theo tên. Booking.students chuyển nguyên mảng sang intake_students_snapshot; không sinh thêm roster chỉ vì migration snapshot và không cộng intake với roster để đếm sĩ số. ID subdocument ban đầu giữ trong snapshot, map đường dẫn nguồn về order chứa snapshot khi cần truy vết. Legacy class-only giữ thứ tự từ source query, không giả thời điểm nhập mới.
6. **Chuyển lịch, ekip và kho:** giữ lịch cũ, tách lead/support/editor/hold; loại việc đếm hai lần hold transferred nhưng giữ chứng cứ lịch sử. Không suy ra assignment chỉ từ portfolio.

    Giữ số đo và size áo/quần của học sinh/thành viên; không chuyển mảng gán trang phục cá nhân thành quan hệ đang hoạt động. Bảo toàn các mảng cũ trong bản sao lưu/lịch sử nguồn. Giữ kho đích dựa trên reservation theo đơn/lịch có ngày và trạng thái thật, không tự cộng thêm reservation từ các mảng cá nhân hoặc từ bảng tổng hợp nhu cầu size.
7. **Chuyển tiền:** tạo payment requests từ depositPayment/paymentRequests; map embedded payment ID sang payments; liên kết receipt và finance transaction bằng ID. Nạp receipt/order trước payment, finance transaction sau payment. Payment request nhận được bao nhiêu tính từ payments; đối chiếu `received` cũ, không tự ghi khoản chênh để làm khớp.
8. **Chuyển ảnh:** album, photo, round/selection, uploaded file, delivery/item, revision/item, feedback. Đối chiếu `publishedVersions`, deliveryHistory và current progress; dữ liệu khác nhau cần review, không làm mất bản bàn giao cũ.
9. **Chuyển kỹ thuật:** outbox, operations, runtime barrier, command collections và completed seed marker. Giữ leases/attempts/key gốc; không chạy hai worker MongoDB/MySQL cùng gửi một outbox hay áp một operation.
10. **Đối chiếu trước cutover:** số lượng theo source/target mapping, tổng thu/hoàn/còn phải thu, bản chốt, lịch/stock, quyền, ảnh và idempotency. Chạy kiểm thử trên MySQL cô lập, transport email/payment/Drive giả.

    Khi triển khai rule báo trước concept, kiểm tra: ngày hiện tại + 2 bị từ chối, + 3 được xét tiếp theo giờ/tài nguyên; buổi sáng ngày + 3 vẫn hợp lệ dù chưa đủ 72 giờ; ranh giới đổi ngày Việt Nam; draft giữ qua nửa đêm phải được kiểm tra lại; đơn đã nhận còn hold hợp lệ vẫn thanh toán/xác nhận bình thường khi còn dưới 3 ngày. Đây là bộ tình huống cần kiểm thử khi triển khai, chưa phải kết quả test hiện tại.

    Portfolio cần kiểm tra: owner không tự công bố; admin xem/duyệt đúng snapshot; draft mới không thay bản đang duyệt; hai admin xử lý đồng thời chỉ một quyết định được ghi; reject/approval không lặp hoặc đảo quyết định đã chốt; reject giữ public cũ; ảnh pending không lộ và không bị cleanup xóa; bản cũ legacy tiếp tục hiển thị; admin/owner mất quyền không thể tiếp tục thao tác. Xem checklist chi tiết trong refactor-notes.md.

    Roster gộp cần kiểm tra: nhập trước khi có class_id, gắn lớp không tăng số học sinh, request gửi lại không nhân đôi, thay/xóa roster có lịch sử và đúng version/gates, không trộn học sinh lớp/đơn khác, lớp có đơn roster rỗng vẫn trả rỗng và lớp legacy không có đơn vẫn đọc được học sinh. DTO members và các ID cũ tiếp tục đúng ngữ cảnh qua adapter.

    Rà soát các bộ lọc/tham số/service đang dùng mùa vụ trước khi triển khai schema không có mùa vụ. Không tự gỡ UI/API hoặc ngầm đổi ý nghĩa bộ lọc sang ngày. Nếu chưa có phương án giữ đúng hành vi, ghi rõ điểm chưa tương thích cần giải quyết trước cutover; chưa tuyên bố phần đó tương đương với nguồn. Truy vấn thuần ngày vẫn dùng ngày tạo/ngày chụp/ngày giao dịch như hiện có. Việc sửa ứng dụng chưa thực hiện trong bước thiết kế.
11. **Cutover có kiểm soát:** chặn ghi trong thời gian ngắn, xử lý các operation/lease còn sống, chuyển phần dữ liệu cuối, kiểm chứng rồi đổi cấu hình và khởi động API/worker đúng namespace. Không tự dùng Redis prefix cũ hoặc đổi chế độ provider.
12. **Theo dõi và khả năng quay lại:** MongoDB giữ bản sao phục hồi; nếu MySQL đã nhận ghi mới, quay lại phải có kế hoạch chuyển ngược/đối chiếu, không chỉ đổi URI rồi bỏ mất giao dịch mới.

### Các trường hợp phải đối chiếu thay vì tự sửa

- Workflow không có Booking; schedule có cả concept và yearbook link; ID tham chiếu không tồn tại; member.student khác lớp của đơn.
- Concept không có dữ liệu dịch vụ hợp lệ hoặc có nhiều gói cũ khác nhau: cần xác định một bộ giá/quyền lợi hiện hành. Gói của đơn cũ không thuộc concept nguồn hoặc snapshot thiếu giá/quyền lợi là xung đột cần đối chiếu; không tự lấy thông tin concept mới để bù.
- Draft/URL/request còn dùng ID gói cũ chưa map được, hoặc bộ lọc mùa vụ chưa có cách giữ đúng nghĩa sau khi bỏ bảng: ghi rõ phần chưa tương thích; không tự bỏ bước, xóa draft hay thay bộ lọc để che vấn đề dữ liệu.
- Trùng username khi đổi collation, trùng reference giữa dịch vụ hoặc trùng receipt identity với nội dung khác nhau.
- Tài khoản role 2/4/5 còn sót: không tự nâng quyền, không cấp lại role; báo danh sách để xử lý riêng.
- Tài khoản nguồn không có vai trò, có nhiều vai trò khác nhau hoặc role không hợp lệ: dừng chuyển tài khoản đó để xác định một vai trò đúng; không tự chọn vai trò đầu tiên/cao nhất hoặc nhân bản tài khoản.
- Số tiền, số đo, ngày/giờ không hợp lệ với miền đích; `NaN`, số vượt miền an toàn; dữ liệu cũ thiếu trường bắt buộc ở đơn mới.
- Có nhiều current quote/change/settlement, hoặc current khác bản history cùng version.
- Quote/settlement legacy chưa có version: giữ NULL cùng ánh xạ nguồn; không tự gán số phiên bản rồi coi là phiên bản khách đã đồng ý. Duplicate return cùng costume/size phải đối chiếu trước khi gộp vào khóa unique; không bỏ một bản ghi tùy ý.
- Thanh toán/receipt/bút toán không khớp đơn hoặc số tiền; dữ liệu concept payment source/method chưa ghi rõ không được tự gán là cash.
- Lịch thiếu giờ hoặc ekip/resources của workflow khác lịch đã xác nhận; hold nguồn bị nhân đôi; album/file không khớp phiên bản.
- Token lớp hiện lưu thô: hash một chiều trong bước chuyển đổi bằng cùng thuật toán kiểm tra đích, giữ liên kết cũ hoạt động; không in token vào log.

## 10. Phạm vi kiểm chứng của bản thiết kế

Thiết kế đối chiếu 30 model trong `backend/src/models`, helper transaction tài nguyên, cấu trúc command catalog, runtime queue và các quy tắc trong AGENTS.md. DBML được kiểm tra tĩnh tên bảng/cột và tham chiếu; chưa chạy DDL hoặc kiểm thử ràng buộc trên MySQL vì đây là bước thiết kế. Cấu hình và dữ liệu MongoDB hiện tại không thay đổi.

### Nguồn kỹ thuật

Các lựa chọn InnoDB/FK/CHECK và locking cần tuân theo tài liệu chính thức MySQL: [CREATE TABLE](https://dev.mysql.com/doc/refman/8.4/en/create-table.html), [foreign keys](https://dev.mysql.com/doc/refman/8.4/en/create-table-foreign-keys.html), [CHECK constraints](https://dev.mysql.com/doc/refman/8.4/en/create-table-check-constraints.html), [generated columns](https://dev.mysql.com/doc/refman/8.4/en/create-table-generated-columns.html), [locking reads](https://dev.mysql.com/doc/refman/8.4/en/innodb-locking-reads.html). File quan hệ theo [cú pháp DBML chính thức](https://dbml.dbdiagram.io/docs/), trong đó quan hệ 1–1 dạng Ref đặt cột FK ở phía phải. Các quyết định về miền nghiệp vụ là đề xuất cho dự án, dựa trên mã nguồn và quy tắc người dùng, không phải yêu cầu của MySQL.
