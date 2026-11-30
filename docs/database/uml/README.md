# UML lớp thực thể MySQL của Yume Studio

Ngày lập: 30/11/2026. Sơ đồ được sinh từ [studio-mysql.dbml](../studio-mysql.dbml), không thay đổi thiết kế DB hoặc ứng dụng đang chạy.

**Phạm vi UML: 51 lớp thực thể, 98 liên kết khóa ngoại, chia 6 nhóm.** Nhóm `he_thong_va_chuyen_doi` được loại khỏi UML theo yêu cầu người dùng. DBML nguồn vẫn có 57 bảng; sáu bảng không đưa vào hình là email_outbox, background_operations, job_runtime, resource_locks, legacy_id_map và seed_markers.

## Mở sơ đồ

- [Bản xem HTML](index.html): mở bằng trình duyệt, chọn nhóm, tìm tên lớp, thu/phóng và kéo sơ đồ; hoạt động ngoại tuyến, không gửi dữ liệu ra ngoài.
- [UML đầy đủ SVG](studio-entities.svg): 51 lớp với thuộc tính và toàn bộ 98 association trong phạm vi đã chọn; có thể phóng to hoặc chèn vào báo cáo.
- [Nguồn UML đầy đủ PlantUML](studio-entities.puml): dùng để chỉnh sửa bằng công cụ hỗ trợ PlantUML.
- [Tổng quan PNG](studio-entities-overview.png) và [tổng quan SVG](studio-entities-overview.svg): 22 lớp chính, lược bớt thuộc tính và quan hệ kiểm toán; bản này giúp định hướng trước khi đọc các nhóm.

## Các nhóm chi tiết

| Nhóm | Số lớp chính | Liên kết | Tệp |
|---|---:|---:|---|
| Tài khoản, lớp và học sinh | 4 | 5 | [SVG](01-accounts-classes.svg), [PNG](01-accounts-classes.png), [PlantUML](01-accounts-classes.puml) |
| Danh mục và portfolio thợ | 12 | 16 | [SVG](02-catalog-portfolio.svg), [PNG](02-catalog-portfolio.png), [PlantUML](02-catalog-portfolio.puml) |
| Đơn hàng và các yêu cầu | 14 | 28 | [SVG](03-orders.svg), [PNG](03-orders.png), [PlantUML](03-orders.puml) |
| Lịch chụp và tài nguyên | 5 | 13 | [SVG](04-schedules-resources.svg), [PNG](04-schedules-resources.png), [PlantUML](04-schedules-resources.puml) |
| Thanh toán và tài chính | 5 | 14 | [SVG](05-payments-finance.svg), [PNG](05-payments-finance.png), [PlantUML](05-payments-finance.puml) |
| Album, bàn giao và chỉnh sửa | 11 | 22 | [SVG](06-albums-delivery.svg), [PNG](06-albums-delivery.png), [PlantUML](06-albums-delivery.puml) |

Mỗi nhóm hiển thị toàn bộ thuộc tính của các lớp chính. Lớp nền nhạt mang nhãn `«reference»` chỉ lặp khóa của một lớp thuộc nhóm khác để đọc liên kết, không tạo thêm thực thể. Mỗi FK trong phạm vi UML xuất hiện đúng một lần trong sáu nhóm, tại nhóm chứa lớp giữ FK. Bản tổng quan và bản toàn bộ là các cách xem bổ sung.

## Ký hiệu

- `«entity»`: lớp thực thể tương ứng một bảng trong thiết kế MySQL. Không thêm phương thức controller/service vào sơ đồ lớp dữ liệu.
- `PK`: khóa chính; `FK`: thành phần khóa ngoại; `UK`: khóa duy nhất. Khóa duy nhất ghép nằm ở phần cuối lớp.
- `[0..1]` sau thuộc tính: thuộc tính có thể NULL. Thuộc tính PK luôn không NULL.
- `1`, `0..1`, `0..*` ở hai đầu association: bội số đối tượng liên kết. FK bắt buộc cho một parent; FK nullable cho không hoặc một parent; unique FK giới hạn số child tương ứng.
- Quan hệ qua bảng nối thể hiện bằng các association tới từng bảng, không vẽ thêm một quan hệ nhiều–nhiều trùng lặp.
- Quan hệ orders–ba bảng chi tiết là các association 1–0..1; ràng buộc nghiệp vụ bổ sung yêu cầu mỗi đơn đúng một loại. Không tự biểu diễn bằng kế thừa hoặc composition/cascade.
- `service_type` là enum yearbook/concept/rental, không tính là một lớp thực thể trong số 51.

## Ràng buộc cần đọc kèm thiết kế

1. Mỗi user đúng một role 0/1/3/6; admin tạo thợ.
2. studentYearbook có đơn hoặc lớp; lớp có thể chưa được tạo lúc nhập roster. Danh sách đầu vào ban đầu là JSON snapshot trong yearbook_orders, không phải lớp/bảng riêng.
3. Profile có nhiều revision nội dung; snapshot gửi duyệt bất biến, admin duyệt trước khi đổi bản công khai. FK ghép của published_content_id bảo vệ việc trỏ đúng hồ sơ. Bản đã công khai từ trước vẫn giữ dấu nguồn legacy.
4. Mỗi payment/request/receipt phải liên kết đúng đơn; FK ghép bảo vệ các liên kết đã định nghĩa. Lịch, stock, gates và các quan hệ phiên bản còn cần kiểm tra transaction/service.
5. delivery_items chỉ có một nguồn ảnh upload hoặc Drive; costume_reservations có đơn hoặc lịch; tối đa một bản current của báo giá/thay đổi/quyết toán cần CHECK/generated unique khi triển khai.

Các CHECK, trạng thái, rule đặt lịch cố định và điều kiện thực hiện không thể được chứng minh đầy đủ chỉ bằng đường nối UML. Đọc [thiết kế](../mysql-design.md) và [checklist refactor](../refactor-notes.md) để triển khai đúng luồng hiện tại. Các phương án gộp thêm được trao đổi nhưng chưa sửa DBML không được tự áp dụng khi sinh sơ đồ.

## Sinh lại sau khi sửa DBML

Chạy tại thư mục gốc dự án:

```powershell
node docs/database/generate-entity-uml.mjs --check
node docs/database/generate-entity-uml.mjs
```

Lệnh `--check` kiểm tra bảng, nhóm, kiểu và khóa đích của FK, bội số, phạm vi loại trừ và độ mới của manifest; không cần thư viện render. Lệnh sinh ảnh dùng sharp đã có trong dự án và Viz.js cài riêng ở thư mục công cụ, không sửa dependency ứng dụng:

```powershell
npm install --prefix .workflow-tools/uml-viz --cache .workflow-tools/uml-npm-cache --no-save --ignore-scripts --no-audit --no-fund @viz-js/viz@3.31.0
node docs/database/generate-entity-uml.mjs
```

Các tệp .puml/.dot, SVG/PNG và viewer được sinh từ cùng metadata. Manifest lưu SHA-256 của DBML để truy vết phiên bản. SVG/PNG được dựng bằng Graphviz qua [Viz.js](https://viz-js.com/api/); nguồn .puml theo [cú pháp class diagram của PlantUML](https://plantuml.com/class-diagram). Nếu sửa thủ công .puml để trình bày báo cáo, giữ bản sửa dưới tên khác để lần sinh lại không ghi đè.
