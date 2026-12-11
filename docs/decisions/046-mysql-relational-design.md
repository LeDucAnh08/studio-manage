# ADR-046: Thiết kế cơ sở dữ liệu quan hệ MySQL

## Trạng thái và ngày

Accepted — thiết kế ngày 30/11/2026, Asia/Bangkok; người dùng đã phê duyệt triển khai. Quyết định runtime/cutover và cấu hình chung ngày 02/12/2026 được ghi tại [ADR-047](047-mysql-runtime-cutover.md); trạng thái nghiệm thu được theo dõi riêng, không suy ra chỉ từ bản thiết kế.

Đổi số từ bản nháp ADR-040 sang ADR-046 khi đồng bộ develop ngày 30/11/2026, vì remote đã có ADR-040–045 cho các thay đổi mô hình MongoDB. Giữ nguyên nội dung thiết kế MySQL; các quyết định nguồn mới phải được đối chiếu trước khi triển khai, không khôi phục collection đã đổi tên hoặc cơ chế đã bỏ.

## Bối cảnh

Hệ thống có 30 model Mongoose, ba dịch vụ, dữ liệu lồng trong đơn hàng và các collection kỹ thuật không có model riêng. Cần biểu diễn quan hệ bằng khóa ngoại mà vẫn giữ snapshot giá/điều khoản, lịch sử, thanh toán chống trùng, giữ tài nguyên và tác vụ nền bền vững.

`Customer` hiện là hồ sơ trường/lớp, không phải tài khoản khách hàng. `Booking` và `BookingWorkflow` là hai phần của cùng một đơn kỉ yếu. Không có lý do nghiệp vụ để biến mỗi đối tượng kỹ thuật này thành một đơn độc lập.

## Phương án đề xuất

- Luồng hệ thống đang có là chuẩn cho việc chỉnh DB, theo yêu cầu ngày 30/11/2026. Mỗi phần phải đối chiếu route/service, API/DTO, frontend và kiểm thử liên quan; ưu tiên adapter/mapping ở lớp dữ liệu để giữ URL, bản nháp, trình tự bước, quyền, trạng thái và gates. Việc gộp/bỏ bảng không tự mở rộng phạm vi thay luồng, ngoài các lựa chọn cụ thể người dùng đã chốt.
- Portfolio sửa mới phải admin 0/1 duyệt trước khi công bố, theo yêu cầu ngày 30/11/2026; người dùng chọn giữ bản đang công khai từ trước và duyệt mọi bản sửa mới. Contents chuyển thành các revision draft/pending_review/approved/rejected/legacy_published, kèm người gửi/người duyệt/thời điểm/lý do; snapshot gửi duyệt bất biến. Profile có published_content_id cùng hồ sơ; duyệt cập nhật con trỏ atomically, reject giữ public cũ. Legacy public giữ dấu nguồn, không giả đã được admin duyệt. Đây là ngoại lệ được yêu cầu rõ ràng với cơ chế tự publish trước đây, chưa triển khai trong ứng dụng.
- Rule bổ sung được chốt ngày 30/11/2026: khách đặt concept trước tối thiểu 3 ngày lịch theo giờ Việt Nam, ngày chụp >= ngày hiện tại + 3. Cách tính theo ngày lịch thay cho đề xuất ban đầu 72 giờ chính xác. Lưu rule ở service, không thêm cột DB. Áp dụng khi khách chọn ngày/tạo đơn hoặc chọn ngày mới khi đổi lịch; không hồi tố vào đơn/hold còn hợp lệ, thanh toán hay xác nhận/bàn giao. Hiện mới ghi thiết kế, chưa triển khai rule vào ứng dụng.
- Người dùng đồng ý các rule lịch concept và bỏ bảng cấu hình ngày 30/11/2026: mở 09:00–19:00, slot cách 30 phút, đệm 60 phút, đặt trước tối thiểu 3 ngày lịch/tối đa 90 ngày, không nghỉ cố định, một buổi concept đồng thời, thời lượng theo concept và giờ Việt Nam. Không có bảng cấu hình giờ studio trong schema đích; helper/DTO settings đọc từ bộ giá trị cố định để giữ luồng. Không tạo thêm giao diện chỉnh rule; dữ liệu cấu hình nguồn giữ trong bản sao lưu.
- MySQL 8.4, InnoDB, `utf8mb4`; thời điểm lưu UTC, quy tắc lịch hiển thị theo `Asia/Ho_Chi_Minh`.
- Dùng bảng `orders` cho danh tính đơn và chủ sở hữu. Mỗi đơn có đúng một bảng chi tiết trong `yearbook_orders`, `concept_orders`, `rental_orders`. Khóa ngoại ghép cùng loại dịch vụ chặn liên kết nhầm loại; transaction ứng dụng bảo đảm tồn tại đúng một chi tiết.
- Chuẩn hóa các quan hệ đang hoạt động: vai trò, học sinh/thành viên, ekip, kho theo size/tình trạng, báo giá, yêu cầu thanh toán, khoản tiền thực nhận và ảnh theo phiên bản.
- Mỗi tài khoản có đúng một vai trò, theo xác nhận ngày 30/11/2026: dùng `users.role_id NOT NULL` tham chiếu `roles.id`, không có bảng nối vai trò. Dữ liệu nguồn thiếu/nhiều vai trò hoặc role đã nghỉ cần đối chiếu riêng, không tự chọn role có quyền cao nhất.
- Chưa dùng mùa vụ theo yêu cầu ngày 30/11/2026: bỏ bảng Season và liên kết mùa vụ khỏi schema đích; chỉ mục truy vấn theo ngày dùng các mốc sẵn có. Giữ dữ liệu nguồn cũ để truy vết. Không tự gỡ bộ lọc/API hoặc đổi nghĩa mùa vụ sang ngày; nếu chưa giữ được hành vi, ghi rõ điểm chưa tương thích cần giải quyết trước cutover.
- Bảng hồ sơ lớp và học sinh dùng đúng tên `classYearbook`, `studentYearbook` theo yêu cầu ngày 30/11/2026; FK class_id tham chiếu classYearbook.id. Đây là các ngoại lệ có chủ đích với quy ước tên bảng snake_case.
- Gộp yearbook_members vào studentYearbook theo yêu cầu ngày 30/11/2026: roster theo order_id, class_id có thể NULL trước khi tạo lớp, giữ contact/request ID/fingerprint/thứ tự và lịch sử theo đơn. Gắn lớp cập nhật cùng dòng, không tạo bản sao Student. Legacy class-only vẫn được giữ; member và Student đã liên kết map cùng dòng theo ID nguồn, không ghép theo tên. Giữ bước nhập học sinh trước tạo lớp, gates/version/idempotency và DTO hiện tại qua adapter.
- Bỏ bảng yearbook_intake_students theo yêu cầu ngày 30/11/2026; lưu Booking.students ban đầu vào yearbook_orders.intake_students_snapshot JSON bất biến. Roster hiện hành vẫn ở studentYearbook, lịch sử ở member_roster_history; giữ fallback trước workflow và khởi tạo roster một lần, không đổi nguồn khôi phục đặt lại từ roster hiện hành sang dữ liệu ban đầu.
- Trang phục kỉ yếu chuẩn bị theo đơn, size và số lượng theo thống nhất ngày 30/11/2026. Bỏ cả hai bảng gán trang phục cá nhân (`student_costumes`, `yearbook_member_costumes`) khỏi schema đích. Giữ số đo/size áo/quần ở hồ sơ học sinh và thành viên của lần chụp; studio chọn mẫu từ loại trong gói và ghi chuẩn bị/giữ kho vào `costume_reservations`. Dữ liệu gán cá nhân cũ giữ trong bản sao lưu/lịch sử nguồn, không tự tạo thêm reservation từ đó.
- Một concept chứa đầy đủ nội dung và một bộ thông tin dịch vụ (giá, thời lượng, số người, quota ảnh, phí thêm ảnh, trang phục). Gộp ConceptPackage vào concepts, bỏ FK package của đơn concept và đổi bảng nối thành concept_costume_types. Admin active 0/1 CRUD concept; xóa logic giữ đơn/portfolio đã tham chiếu. Giá/quyền lợi đơn cũ giữ theo snapshot; nhiều gói nguồn khác nhau cần đối chiếu, không tự chọn gói đầu tiên. Adapter giữ packageId, projection catalog, URL và draft hiện có; không tự bỏ bước chọn/xem dịch vụ vì gộp bảng. Quyền quản lý thông tin concept theo yêu cầu người dùng là ngoại lệ cụ thể với phạm vi tách gói của ADR-030, không cho phép thiết kế lại các màn hình khác. Hồ sơ thợ và giờ studio vẫn riêng; ứng dụng hiện tại chưa thay đổi.
- Tài khoản thợ do admin 0/1 tạo trực tiếp, gán role 3, theo xác nhận ngày 30/11/2026. Bỏ AccountRequest và nguồn tham chiếu yêu cầu đăng ký khỏi schema đích. User đã tồn tại được chuyển bình thường; dữ liệu yêu cầu cũ giữ trong bản sao lưu có kiểm soát, không tự sinh thêm tài khoản.
- Giữ JSON có chủ đích cho nội dung biên tập, chứng cứ từ provider và snapshot lịch sử. Không dùng JSON thay cho khóa ngoại tài khoản/đơn/ảnh đang hoạt động.
- Dùng bản đồ ID để giữ truy vết MongoDB và tương thích ID trên API trong quá trình chuyển đổi; không ép ObjectId thành số và không ghép dữ liệu theo tên.
- Redis/BullMQ vẫn là hàng đợi; outbox, operation, lease và runtime barrier nằm trong MySQL khi thực hiện chuyển đổi sau này.

Thiết kế chi tiết và sơ đồ: [MySQL](../database/mysql-design.md). Định nghĩa bảng/quan hệ: [DBML](../database/studio-mysql.dbml).

Các điểm cần sửa trong mã nguồn và kiểm thử được theo dõi ở [Ghi chú refactor DB](../database/refactor-notes.md).

## Các lựa chọn đã cân nhắc

1. **Giữ ba bảng đơn độc lập, mỗi bảng liên quan có ba khóa ngoại tùy chọn**: gần cấu trúc MongoDB hơn nhưng lặp lại các ràng buộc trong thanh toán, lịch sử, tác vụ nền và album. Không chọn cho bản thiết kế đích.
2. **Một bảng đơn rất lớn**: ít bảng nhưng nhiều cột không áp dụng cho hai dịch vụ còn lại, khó diễn đạt ràng buộc. Không chọn.
3. **Mỗi document chuyển thành một cột JSON**: dễ sao chép ban đầu nhưng không đạt mục tiêu quan hệ và khó bảo vệ tài nguyên/tiền bằng ràng buộc. Không chọn.

## Hệ quả và phạm vi

- Có thêm bảng nối và bảng chi tiết; đổi lại các tham chiếu nghiệp vụ có đích rõ ràng, thống kê dùng JOIN thay cho lookup trên document.
- Hợp nhất danh tính đơn và thanh toán là thay đổi cấu trúc có chủ đích. Cần adapter API và kiểm thử đối chiếu trước khi chuyển hệ thống.
- DBML là thiết kế logic, chưa phải migration SQL thực thi. Các CHECK, generated column và quy tắc transaction được ghi riêng để không nhầm mức bảo đảm của sơ đồ với triển khai.
- ADR-038 và cấu hình Atlas hiện tại vẫn có hiệu lực vận hành. Không sửa `.env`, provider mode, background job mode hoặc dữ liệu hiện tại trong công việc thiết kế này.
- Giữ các quyết định ADR-031/032/035/036/037/039: validation, đăng nhập, vai trò 0/1/3/6, tác vụ nền, không khôi phục Telegram hoặc tài khoản seed đã xóa.
