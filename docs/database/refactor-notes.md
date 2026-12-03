# Ghi chú refactor cấu trúc DB MySQL

Cập nhật ngày 02/12/2026: đã refactor và cutover MySQL theo ADR-047. [Báo cáo nghiệm thu](mysql-cutover-report.md) và [checklist triển khai hiện tại](../../tasks/mysql-refactor/todo.md) ghi bằng chứng, phạm vi kiểm thử và giới hạn còn quan sát được. Các mục chi tiết bên dưới giữ danh mục đối chiếu của giai đoạn thiết kế để truy vết yêu cầu; trạng thái triển khai hiện hành được chốt ở hai tài liệu trên.

## MySQL local đã dựng

- [x] Instance riêng `127.0.0.1:3307/studio_mysql`, MySQL 8.0.43; credential chỉ lưu local, app user quyền DML và kết nối TLS.
- [x] Nạp 57 bảng, 102 FK, 193 CHECK và 7 generated unique columns; chỉ seed role 0/1/3/6 và resource lock. Các mục bên dưới về nghiệp vụ/API/migration dữ liệu vẫn chưa hoàn tất.
- [x] Kiểm thử ràng buộc bằng transaction rollback và kiểm tra quyền/TLS. Xem [mysql-local.md](mysql-local.md) để khởi động, dừng và chạy lại.
- [x] Nạp SQL ban đầu vào Railway MySQL 8.4.13, đối chiếu đủ 57 bảng, 102 FK, 193 CHECK enforced và 7 generated unique; xem [bằng chứng Railway](railway.md).
- [x] Diễn tập/import transaction và verify từng trường trên Railway 8.4/case=0; 66 API/guard/ảnh, 8 màn hình dữ liệu thật và worker thật đạt. Moderation ghi nghiệp vụ được kiểm thử với SQL fixture cô lập. Xem phạm vi trong báo cáo nghiệm thu.

Nguồn thiết kế: [MySQL](mysql-design.md), [DBML](studio-mysql.dbml), [ADR-046](../decisions/046-mysql-relational-design.md). Dấu `[ ]` thể hiện chưa triển khai/chưa kiểm chứng. Khi làm xong mới đánh dấu và ghi bằng chứng kiểm thử. Tiếp tục bổ sung file này khi người dùng chốt thay đổi thiết kế.

Lần đối chiếu mã nguồn ban đầu dựa trên root commit 31bafe2 (backend 318f3e9, frontend 9125343). Khi đồng bộ develop ngày 30/11/2026, remote đã có mô hình Role, Class, PackageDetail, ConceptDetail và Album/Photo dùng chung theo ADR-040–045. Các tên Customer/ConceptPackage/Season và cấu trúc album cũ trong phần ánh xạ là dấu nguồn lịch sử; trước khi triển khai cần đọc lại các model/collection hiện hành, không tạo lại collection cũ hoặc phục hồi mùa vụ. Việc đồng bộ này không tự thay đổi các quyết định thiết kế MySQL người dùng đã chốt.

## 1. Nguyên tắc thực hiện

- [ ] Trước khi sửa từng phần, đối chiếu model → route/controller/service → API/DTO → frontend → kiểm thử đang có. Ghi rõ bảng/cột mới thay dữ liệu nguồn nào.
- [ ] Giữ URL, trình tự thao tác, draft, Back context, validation, quyền, trạng thái, snapshot và gates hiện tại, trừ các thay đổi nghiệp vụ được người dùng chốt rõ dưới đây.
- [ ] Ưu tiên adapter ở lớp dữ liệu để giữ hợp đồng API. Không đổi tên trường/route frontend hàng loạt chỉ vì đổi tên bảng hoặc kiểu khóa chính.
- [ ] Dữ liệu nguồn không khớp schema đích phải được báo đối chiếu; không tự chọn vai trò cao nhất, gói đầu tiên, ghép học sinh trùng tên hoặc tạo khoản tiền bù.
- [ ] Không thay `.env`/Atlas đang dùng, không chuyển chế độ email/SePay/BullMQ, không seed lại dữ liệu đã xóa trong bước thiết kế.

## 2. Admin duyệt portfolio thợ trước khi công bố

**Đã chốt:** giữ bản đang công khai từ trước; mọi bản sửa mới phải admin duyệt. Thợ vẫn sửa/lưu nháp/xem trước trong workspace riêng. Bị từ chối hoặc đang chờ duyệt không ảnh hưởng bản khách đang thấy.

### 2.1 DB và tính toàn vẹn

- [ ] `photographer_profile_contents` lưu revision với state draft/pending_review/approved/rejected/legacy_published; bỏ giới hạn unique profile/state cũ để lưu được nhiều quyết định lịch sử.
- [ ] Lưu submitted_by/submitted_at và reviewed_by/reviewed_at/review_note trên đúng bản gửi. Từ chối bắt buộc lý do.
- [ ] Nội dung và `photographer_portfolio_images` của bản đã gửi duyệt là snapshot bất biến. Chỉnh tiếp phải ở bản draft khác, không cập nhật ảnh/caption/permitted của pending.
- [ ] Mỗi hồ sơ tối đa một draft và một pending_review bằng generated unique nullable. Không dùng unique profile/state cho mọi trạng thái.
- [ ] Profile có published_content_id, FK ghép chặn trỏ sang content của hồ sơ khác. Bản công khai phải approved hoặc legacy_published; published_revision khớp content được chọn.
- [ ] Approve ghi quyết định và đổi con trỏ công khai trong một transaction; reject giữ con trỏ cũ. Khóa/conditional update chặn hai admin cùng quyết định hoặc đổi ý trên một bản đã chốt.
- [ ] Nạp profile trước với con trỏ NULL, sau đó content/ảnh và con trỏ; không tắt FK để xử lý vòng tham chiếu.

### 2.2 Backend và quyền

Tham chiếu: [route portfolio](../../backend/src/routes/photographerPortfolio.ts), [service portfolio](../../backend/src/services/photographerPortfolio.ts), [route concept](../../backend/src/routes/concepts.ts).

- [ ] Giữ thao tác save draft/preview của chủ hồ sơ; thay khả năng tự công bố bằng gửi duyệt, chỉ cho owner active role 3 thực hiện.
- [ ] Endpoint cũ `/me/portfolio/publish` không được tiếp tục tự public. Nếu dùng làm adapter gửi duyệt phải trả đúng trạng thái/thông báo chờ duyệt, không trả “Đã công khai”.
- [ ] Rà soát `saveAdminPortfolio`, cập nhật published và các đường ghi profile khác để không có lối tắt công bố bản sửa ngoài quyết định duyệt đúng revision.
- [ ] Thêm thao tác admin xem danh sách/bản gửi, approve/reject với kiểm tra active role 0/1 tại API; FK tới user chưa chứng minh quyền duyệt.
- [ ] Admin xem đúng content_id/revision đã gửi. Khi duyệt kiểm tra lại chủ hồ sơ, concept được phân công/active, nội dung và quyền công khai ảnh theo validator hiện tại.
- [ ] Không cho gửi thêm khi còn một pending; cho lưu một draft khác để tiếp tục soạn. Khi bản trước có quyết định, gửi draft mới thành revision mới.
- [ ] `publicPortfolio` và DTO phục vụ chọn thợ/hồ sơ công khai đọc đúng published_content_id. Giữ renderer và các bộ lọc active user/concept/permitted hiện có.
- [ ] `portfolioState` trả đúng draft, public và trạng thái duyệt. `hasDraft` dựa trên dữ liệu thực tế, không chỉ so revision của header với published_revision.
- [ ] Media pending/draft chỉ owner hoặc admin có quyền xem. Giữ quy tắc hiện tại đối với media đã được công khai; không cho URL upload pending trở thành static public.
- [ ] `removeUnused`/cleanup phải xét các revision và ảnh đang được giữ, nhất là pending và public; không xóa file mà admin đang duyệt.
- [ ] Duyệt portfolio không đổi assignment concept, không cho admin sửa nội dung thay tác giả, không mở portfolio kỉ yếu.

### 2.3 Frontend

Tham chiếu: [workspace portfolio](../../frontend/src/pages/PhotographerPortfolioPage.tsx), [renderer portfolio](../../frontend/src/components/PhotographerPortfolio.tsx), [hồ sơ công khai](../../frontend/src/pages/PhotographerPublicPage.tsx).

- [ ] Đổi hành động xuất bản trực tiếp thành gửi duyệt; giữ form, preview và cảnh báo unsaved changes hiện tại.
- [ ] Hiển thị trạng thái nháp/chờ duyệt/được duyệt/bị từ chối, lý do từ chối và revision đang được xét; phân biệt draft mới với bản đã gửi.
- [ ] Bổ sung giao diện admin xem đúng snapshot, ảnh, tác giả, thời điểm gửi và nhập quyết định/lý do. Vị trí điều hướng cần theo workspace phù hợp; không đưa form sửa hồ sơ thợ vào màn hình concept.
- [ ] Trang khách tiếp tục dùng bản đang công khai trong lúc chờ duyệt/reject; không render draft hoặc pending vào phần giới thiệu/chọn thợ.

### 2.4 Dữ liệu cũ và kiểm thử

- [ ] Portfolio đang public chuyển thành legacy_published và tiếp tục hiển thị. Không tạo reviewed_by giả hoặc tự đánh dấu là admin đã duyệt.
- [ ] Map draft và public theo revision thực tế; bản trùng revision/nội dung phải đối chiếu trước khi gộp. Timestamp không xác định giữ NULL thay vì tạo ngày duyệt giả.
- [ ] Kiểm thử owner không tự public được, admin sai quyền bị chặn, reject bắt buộc lý do và bản public cũ vẫn giữ nguyên.
- [ ] Kiểm thử thợ sửa draft khi pending: admin vẫn thấy/duyệt đúng snapshot ban đầu; approve không xóa draft mới.
- [ ] Kiểm thử hai admin quyết định đồng thời, gửi/duyệt lặp và quyết định trên bản đã chốt; không có double-approval hoặc ghi đè kết quả.
- [ ] Kiểm thử ảnh pending không lộ, admin có thể xem với đúng quyền, cleanup không xóa ảnh pending/public và mất quyền có hiệu lực ngay.
- [ ] Mở rộng [test backend portfolio](../../backend/tests/photographer-portfolio.cjs) và [test frontend portfolio](../../frontend/src/pages/PhotographerPortfolioPage.test.tsx); chỉ đánh dấu hoàn thành sau khi chạy trên persistence mới và xác minh các tình huống trên.

## 3. Tài khoản một vai trò và admin tạo thợ

Tham chiếu: [User](../../backend/src/models/User.ts), [userController](../../backend/src/controllers/userController.ts), [auth](../../backend/src/middleware/auth.ts), [UsersPage](../../frontend/src/pages/UsersPage.tsx).

- [ ] Lưu `users.role_id` bắt buộc; không có user_roles, giữ ID 0/1/3/6 và không tái sử dụng 2/4/5.
- [ ] Adapter có thể trả `roles: [role_id]` cho DTO/session/token cũ. Payload mảng tương thích chỉ chấp nhận đúng một vai trò hợp lệ; không tự chọn phần tử đầu/cao nhất.
- [ ] Admin 0/1 tạo tài khoản thợ role 3; bỏ luồng yêu cầu cấp tài khoản thợ/AccountRequest ở đích. Giữ đăng ký/xác thực khách hàng đang có.
- [ ] Tài khoản có nhiều/thiếu vai trò hoặc role đã nghỉ phải được đối chiếu riêng. Không tự nâng quyền hoặc tạo user từ request pending/rejected.
- [ ] Giữ password hash, trạng thái active, email đã xác thực và thông báo nội bộ; không phục hồi Telegram hoặc tài khoản seed đã xóa.

## 4. Lớp, học sinh và trang phục kỉ yếu

Tham chiếu: [customerController](../../backend/src/controllers/customerController.ts), [CustomerDetailPage](../../frontend/src/pages/CustomerDetailPage.tsx), [bookingCostumes](../../backend/src/services/bookingCostumes.ts).

- [ ] Map Customer → classYearbook, gộp Student và BookingWorkflow.members → studentYearbook. Không có bảng roster riêng. Giữ đúng tên hoa/thường; DTO members/class_id/studentId và ID member/Student cũ được adapter ánh xạ theo ngữ cảnh, không bắt frontend đổi toàn bộ tên trường.
- [ ] Thêm order_id, request_id, request_fingerprint, contact, position vào studentYearbook; class_id nullable trước khi lớp được tạo. Có ít nhất order hoặc class, request/position unique theo order; FK ghép chặn sai lớp khi cả hai có giá trị.
- [ ] Đối chiếu ensureWorkflow/createLinkedCustomer/syncPackageMembers trong workflowController: roster được nhập theo đơn trước; tới bước tạo lớp chỉ gắn class_id trên dòng hiện có, bỏ việc tạo/sync một bản sao Student. Giữ thời điểm tạo lớp, quyền/gates, version, memberEntry và idempotency hiện tại.
- [ ] API lớp đọc studentYearbook theo đúng order liên kết; không có order mới dùng class-only legacy. Roster rỗng của đơn vẫn trả rỗng, không lấy các dòng legacy để lấp. Không union học sinh của các lần chụp cùng lớp; ngữ cảnh nhiều order phải được xác định rõ.
- [ ] Bỏ bảng intake học sinh, chuyển Booking.students sang yearbook_orders.intake_students_snapshot (JSON), giữ ID nguồn nếu có và thứ tự/số đo/liên hệ/ghi chú ban đầu. Roster hiện hành chỉ ở studentYearbook; member_roster_history vẫn lưu bản trước thay đổi. Không tự sửa snapshot đầu vào khi cập nhật roster hoặc bù snapshot rỗng bằng roster mới.
- [ ] ensureWorkflow khởi tạo roster từ snapshot đúng một lần; DTO chưa có workflow có thể đọc fallback từ snapshot, DTO đã có workflow phải giữ roster hiện hành kể cả rỗng. Luồng đặt lại trong [bookingDraft](../../frontend/src/services/bookingDraft.ts) tiếp tục đọc record.workflow.members, không đổi sang snapshot ban đầu làm mất chỉnh sửa của khách.
- [ ] Kiểm thử snapshot không đổi sau sửa/xóa roster, thứ tự/ID/field được giữ qua migration, khởi tạo roster không nhân đôi, snapshot rỗng và khôi phục đặt lại vẫn giữ danh sách hiện hành.
- [ ] Migration ghép member và Student theo member.student + lớp/đơn, ưu tiên trường member như source, không ghép theo tên. Student dư/chưa liên kết giữ class-only. Một Student nguồn bị nhiều đơn/member dùng phải có map theo source_path ngữ cảnh hoặc báo đối chiếu, không ép dùng chung dữ liệu hiện hành.
- [ ] Khi thay/xóa roster, lưu lịch sử và cập nhật tổng sĩ số/lớp trong transaction hiện có; giữ ghi chú/liên hệ/số đo và không xóa học sinh legacy/đơn khác ngoài phạm vi.
- [ ] Kiểm thử nhập roster chưa có lớp, gắn lớp không nhân bản, gửi request trùng, class/order mismatch, roster rỗng, lớp legacy, sửa/xóa và quay lại từ màn hình lớp/đơn theo đúng quyền.
- [ ] Bỏ student_costumes và yearbook_member_costumes. Giữ số đo/size áo/quần ở hồ sơ học sinh và snapshot/member của lần chụp.
- [ ] Tổng hợp nhu cầu size theo đơn và loại trang phục trong gói; studio chọn mẫu cụ thể, ghi order/costume/size/quantity/ngày/trạng thái vào costume_reservations.
- [ ] Không biến bảng tổng hợp số đo thành một nguồn giữ kho thứ hai hoặc tự cộng reservation từ mảng gán cá nhân cũ. Giữ chứng cứ gán cá nhân cũ trong bản sao lưu/lịch sử.
- [ ] Giữ costume_inventory theo mẫu/size/tình trạng; chỉ dùng kho good, kiểm tra quantities và giữ/nhả kho trong transaction.
- [ ] Giữ lịch sử lịch chụp/ekip, quyền xem và Back context của lớp; không phục hồi giao dịch/tổng thu chi trên màn hình lớp.

## 5. Concept gộp thông tin dịch vụ và admin CRUD

Tham chiếu: [routes/concepts](../../backend/src/routes/concepts.ts), [conceptBooking](../../backend/src/services/conceptBooking.ts), [conceptService](../../frontend/src/services/conceptService.ts), [conceptDraft](../../frontend/src/services/conceptDraft.ts), [ConceptManagePage](../../frontend/src/pages/ConceptManagePage.tsx).

- [ ] Gộp ConceptPackage vào concepts: giá, thời lượng, số người, quota, phí ảnh thêm, số lượng trang phục và nội dung dịch vụ. Không còn bảng gói concept/FK package của đơn concept.
- [ ] Đổi quan hệ loại trang phục thành concept_costume_types; giữ assignment thợ ở photographer_concepts.
- [ ] Nguồn có nhiều gói khác nhau/không có gói cần xác định bộ thông tin hiện hành; không tự chọn gói đầu tiên hoặc union quyền lợi.
- [ ] Giữ snapshot đơn cũ, tên/giá/quyền lợi đã đồng ý và ID nguồn. Không định giá lại đơn cũ theo concept mới.
- [ ] Adapter giữ packageId, packageVersion, trường package trong DTO đơn, projection catalog `{concepts, packages, settings}`, URL và draft đang có khi cần. Kiểm tra version vẫn phải gắn đúng concept đích; không bỏ version check hoặc làm mất idempotency do đổi ID.
- [ ] Giữ trình tự xem dịch vụ → chọn lịch → chọn thợ → chuẩn bị → review → cọc. Không bỏ bước/thay route chỉ vì không còn bảng package.
- [ ] Admin active 0/1 CRUD concept, dùng version để chống ghi đè. Xóa logic giữ đơn/portfolio lịch sử; chặn đặt mới và không cascade chứng từ.
- [ ] Giữ hồ sơ cá nhân thợ và rule giờ studio ngoài form concept; mở rộng đúng các trường dịch vụ người dùng yêu cầu, không thiết kế lại màn hình không liên quan.
- [ ] Kiểm thử draft cũ, đường dẫn cũ, khôi phục đơn, giá/version đổi giữa lúc review và submit, concept ẩn/xóa và các đơn đang tồn tại.

## 6. Rule concept cố định và báo trước 3 ngày lịch

- [ ] Không có studio_settings; chuyển nguồn đọc settings sang cấu hình cố định và giữ DTO cần cho frontend.
- [ ] Dùng đúng bộ đã chốt: 09:00–19:00, slot 30 phút, buffer 60 phút, tối đa 90 ngày, không nghỉ cố định, một buổi concept đồng thời cho studio, thời lượng từ concept và giờ Việt Nam.
- [ ] Tối thiểu 3 ngày lịch theo Asia/Ho_Chi_Minh: đặt ngày 1 chọn từ ngày 4, không dùng now+72 giờ. Kiểm tra ở calendar/availability và API tạo/chọn ngày mới.
- [ ] Phân biệt kiểm tra ngày mới với xử lý đơn đã tiếp nhận. Không thêm điều kiện minimum lead vào helper dùng chung rồi làm webhook/cọc/xác nhận/bàn giao đơn hợp lệ bị lỗi khi ngày chụp đến gần.
- [ ] Không tạo màn hình/bảng cấu hình thay thế. Endpoint settings cũ nếu còn bên gọi phải xử lý rõ việc không hỗ trợ cập nhật, không báo thành công giả.
- [ ] Kiểm thử ngày +2/+3, buổi sáng +3 chưa đủ 72 giờ, nửa đêm Việt Nam, draft qua ngày, thời lượng kết thúc đúng 19:00, buffer và giới hạn 90 ngày.

## 7. Bỏ mùa vụ khỏi schema

- [ ] Không có seasons hoặc season_id trong DB đích; nguồn cũ giữ ở bản sao lưu.
- [ ] Kiểm kê các filter/API/service tự resolve mùa còn trong source. Việc bỏ bảng không tự cho phép bỏ bộ lọc hoặc đổi ngầm ý nghĩa thành lọc ngày.
- [ ] Ghi rõ cách giữ hành vi hoặc phần chưa tương thích cần xử lý trước chuyển đổi; chưa tuyên bố tương đương khi chưa có phương án.

## 8. Orders, transaction, thanh toán và tài nguyên

Tham chiếu: [workflowController](../../backend/src/controllers/workflowController.ts), [workflowTransactions](../../backend/src/services/workflowTransactions.ts), [rentalCheckout](../../backend/src/services/rentalCheckout.ts), [depositPayment](../../backend/src/services/depositPayment.ts), [sepay](../../backend/src/services/sepay.ts).

- [ ] Booking + BookingWorkflow ghép theo ID thành một đơn kỉ yếu; orders và subtype chỉ là tổ chức lưu trữ, không thêm trạng thái chung thay lifecycle/intake/status hiện có.
- [ ] quotes/quote_lines chuyển từ quote + quote.lines lồng trong nguồn; giữ automaticQuote của thuê mới và quote từ packageAgreement đã được khách đồng ý của kỉ yếu. Không thêm bước admin báo giá/khách chấp nhận lại cho đơn tự động. Nhánh báo giá thủ công vẫn giữ gates/version/acceptance đúng nguồn, không tự xóa vì luồng mới có chốt giá tự động.
- [ ] API/detail/list tiếp tục trả định danh, status, progress và snapshot đúng dịch vụ. Giữ phân trang server, bộ lọc và contextual Back của feed gộp.
- [ ] Thay session MongoDB bằng transaction InnoDB, giữ cơ chế khóa tài nguyên thống nhất. Mọi đường giữ/nhả/đổi stock, ekip, lịch và xác nhận phải tham gia cùng cơ chế.
- [ ] Không đếm hai lần hold đã transferred sang workflow/schedule; giữ lịch/ngày/turnaround/expiry theo nguồn và không coi dữ liệu legacy thiếu giờ là rảnh.
- [ ] Phân biệt payment_requests với payments thực nhận/hoàn. Unique receipt/reference, liên kết đúng đơn và bút toán chống ghi lặp; kiểm thử nộp thiếu/thừa/muộn, retry và payload conflict.
- [ ] Giữ checkout dùng chung và expiresAt gốc; không tạo QR mới chỉ do reload hoặc chuyển DB.
- [ ] Thuê mới cọc ứng trước 30% phí thuê tính ngày gồm hai đầu, không cộng cọc vào phí; bảo toàn security deposit/điều kiện hoàn của đơn cũ.
- [ ] Trạng thái kỉ yếu “Đang chụp” chỉ trong lịch xác nhận theo cửa sổ [start,end), không kích hoạt bởi lịch đề xuất.
- [ ] Thiết kế guard nhận diện MySQL/test tương đương chính sách email/SePay hiện tại; không tắt kiểm tra an toàn hoặc mở gửi email thật/giả lập tiền trên DB cô lập để làm test qua.

## 9. Album, outbox và BullMQ

Tham chiếu: [conceptAlbum](../../backend/src/services/conceptAlbum.ts), [bookingDelivery](../../backend/src/services/bookingDelivery.ts), [jobQueue](../../backend/src/services/jobQueue.ts), [worker](../../backend/src/workers/main.ts), [background jobs](../background-jobs.md).

- [ ] Giữ album, ảnh, lựa chọn, phiên bản bàn giao, nghiệm thu và góp ý theo đúng snapshot; không làm mất file đã bàn giao khi đồng bộ lại.
- [ ] Kiểm tra actor/assignment/version/lease lại sau khi tải Drive bên ngoài transaction; snapshot và operation succeeded commit cùng transaction.
- [ ] Outbox ghi cùng transaction nghiệp vụ, enqueue sau commit. Giữ provider key, số lần thử, first_attempt_at và cửa sổ gốc, không reset khi đổi DB.
- [ ] Namespace queue/runtime barrier định danh đúng DB đích; không để worker MongoDB và MySQL cùng áp một tác vụ. Không tự chuyển mode hoặc dùng nhầm Redis prefix.
- [ ] Kiểm thử crash giữa commit–enqueue, retry, lease hết hạn, worker cũ và Redis mất kết nối mà không gửi lại tiền/email/ảnh ngoài ý muốn.

## 10. Kiểm chứng trước khi chuyển ứng dụng

- [ ] Sinh và chạy migration SQL trên MySQL cô lập; kiểm tra FK/CHECK/generated unique bằng thao tác thật, không chỉ đọc DBML.
- [ ] Chuyển dữ liệu bản sao và đối chiếu số bản ghi/tổng tiền/snapshot/liên kết. legacy_id_map giữ ID cũ và đường dẫn subdocument; không ghép bằng tên hoặc ép ObjectId thành số.
- [ ] Chạy các kiểm thử nghiệp vụ hiện có với persistence mới và bổ sung kiểm thử cho những ngoại lệ đã chốt; không xóa/bỏ qua assertion chỉ để test qua.
- [ ] Kiểm tra trình duyệt các hành trình bị ảnh hưởng: đăng nhập/quản lý tài khoản, ba dịch vụ, roster/stock, portfolio gửi duyệt/admin duyệt, thanh toán và bàn giao. Ghi rõ test giả API hay end-to-end thật.
- [ ] Kiểm kê outbox/operation/lease đang sống, sao lưu phục hồi, phương án dừng ghi ngắn và chuyển cuối trước cutover. Không tự chuyển DB/mode trong công việc thiết kế này.
- [ ] Có phương án đối chiếu dữ liệu ghi mới nếu phải quay lại MongoDB; đổi URI đơn thuần sau khi MySQL nhận ghi sẽ không đủ để phục hồi đầy đủ.

## 11. Cách cập nhật ghi chú

Kiểm tra tiếp sau khi tắt Mongo ngày 02/12/2026 đạt 47/47 backend SQL, 585/585 frontend, 57/57 API Railway và 13 nhóm kiểm tra Chrome/MySQL cô lập. Đã sửa hash token của link nhập học sinh lớp mới, giữ khả năng đọc link đã cấp; gom truy vấn lịch concept và kho thuê cho màn hình chọn dịch vụ, giữ kiểm tra xác nhận có khóa/transaction. So sánh helper đọc mới với helper checkout cũ có regression ở các biên lịch/kho. Chi tiết bằng chứng, hành vi và giới hạn hiệu năng: [báo cáo kiểm chứng](mysql-verification-report.md). Cấu hình Mongo hiện là comment và instance dự án đã dừng theo yêu cầu mới; các checklist thiết kế bên trên là lịch sử phạm vi, cần đối chiếu các báo cáo triển khai đã liên kết.

Tiến độ triển khai ngày 02/12/2026 được theo dõi tại [tasks/mysql-refactor/todo.md](../../tasks/mysql-refactor/todo.md). API/worker đã chuyển MySQL, maintenance đã tắt và cấu hình gộp vào `.env` chung. Backend SQL 38 test và frontend 585 test đạt; báo cáo phân biệt browser SQL fixture có ghi nghiệp vụ với 66 API/8 màn hình đọc dữ liệu Railway thật. Đúng 15 ảnh thiếu được giữ tham chiếu theo phê duyệt, có danh sách và hash riêng. Những checklist thiết kế chi tiết cần đọc cùng bằng chứng hiện hành, thay vì suy ra trạng thái chỉ từ việc đã có DBML.

Mỗi lần chốt thay đổi tiếp theo, bổ sung vào nhóm phù hợp: hành vi trước/sau, bảng/cột chịu ảnh hưởng, điểm code nguồn cần đối chiếu, cách giữ tương thích và tình huống kiểm thử. Chỉ đánh dấu hoàn thành kèm bằng chứng sau khi mã nguồn và kiểm thử tương ứng thực sự hoàn tất.

Sau khi chỉnh DBML, sinh lại [UML lớp thực thể](uml/README.md) và chạy generate-entity-uml.mjs --check để phát hiện sơ đồ cũ. UML bỏ nhóm he_thong_va_chuyen_doi theo yêu cầu trình bày; không dùng phạm vi UML để xóa các bảng hạ tầng khỏi DB.
