# ADR-050 Admin và Sale tạo đơn đặt hộ trực tiếp

Ngày 2026-12-08. Trạng thái đã triển khai.

Người dùng yêu cầu admin và Sale thực hiện toàn bộ phần đặt hộ, từ nhập thông tin đến tạo đơn chính thức trong giao diện quản trị. Quyết định này thay thế yêu cầu khách xác nhận trước khi tạo đơn đặt hộ trong ADR-048.

## Quy trình

Admin/Sale chọn tài khoản khách đang hoạt động, soạn và lưu nháp, xem thông tin và giá được máy chủ tính, rồi xác nhận thao tác **Tạo đơn chính thức**. Đơn được gắn với khách đã chọn. Nhân viên tiếp tục xử lý đơn tại trang chi tiết quản trị của dịch vụ tương ứng.

`POST /api/sales/order-proposals/:id/complete` dành cho vai trò 0/1/7, nhận `expectedVersion`, `accepted: true` và `summaryFingerprint` của bản xem trước. Máy chủ xác minh lại tài khoản nhân viên/khách, phiên bản, giá, điều khoản, lịch và tồn kho qua checkout hiện có. Bản xem trước sai lệch yêu cầu nhân viên kiểm tra lại.

Tạo snapshot bất biến, tạo đơn và cập nhật yêu cầu hoàn tất nằm trong cùng transaction. Khóa người dùng theo thứ tự, khóa yêu cầu và khóa tài nguyên phục vụ retry/đồng thời. Mỗi yêu cầu/phiên bản tạo một đơn. Yêu cầu đã chủ động lưu được giữ để sửa hoặc thử lại. Thông tin chưa lưu chỉ được giữ khi form đang mở.

Lịch sử tạo đơn và sự kiện `sale-proposal.complete` ghi tài khoản nhân viên thực hiện. `orders.client_id` lưu khách sở hữu đơn. Kỉ yếu tiếp tục bước kiểm tra và duyệt, concept và thuê trang phục đi vào trạng thái chờ cọc theo checkout của từng dịch vụ.

## Tương thích

Snapshot, phản hồi và đường dẫn đơn cũ tiếp tục đọc được. Các yêu cầu đã gửi theo quy trình ADR-048 hỗ trợ đường xác nhận của đúng khách để hoàn thành hồ sơ đang xử lý. Giao diện nhân viên dùng thao tác tạo đơn trực tiếp cho các bản nháp và yêu cầu còn xử lý.

## Dữ liệu chưa lưu khi đặt hộ

Theo yêu cầu bổ sung ngày 2026-12-08, bỏ cơ chế nhớ bản đang soạn riêng theo khách. Thoát form, chuyển sang màn khác ngoài quy trình đặt hộ, đổi khách/dịch vụ, đóng hoặc tải lại trang sẽ xóa dữ liệu chưa lưu và phiên soạn. Dữ liệu tạm chỉ phục vụ các bước trong cùng quy trình đang mở, gồm chọn gói/thợ concept và chọn trang phục thuê. Đổi tab/Alt+Tab, lỗi nhập liệu và lỗi API khi vẫn đang ở form giữ nguyên thông tin.

Các cache đặt hộ cũ được dọn, một lần tải ứng dụng mới không tiếp tục phiên soạn cũ. Chỉ yêu cầu đã chủ động **Lưu yêu cầu** mới được mở lại từ danh sách và chỉnh sửa từ snapshot đã lưu. Bản nháp và chức năng đặt lại dịch vụ của khách hàng tự đặt được giữ nguyên.

## Xóa yêu cầu

Theo yêu cầu ngày 2026-12-08, Admin/Sale có nút **Xóa yêu cầu** trong chi tiết, kèm xác nhận xóa vĩnh viễn. `DELETE /api/sales/order-proposals/:id` nhận `expectedVersion`, kiểm tra lại vai trò 0/1/7 đang hoạt động và khóa yêu cầu trong transaction. Có thể xóa bản nháp, yêu cầu đã gửi, yêu cầu chỉnh sửa và yêu cầu thu hồi khi chưa tạo đơn. Các phiên bản đi cùng được xóa trong cùng transaction. Sau thành công, giao diện về danh sách và giữ tab/trang trước đó.

Yêu cầu đã xác nhận hoặc có bất kỳ phiên bản liên kết đơn nào không được xóa, để giữ snapshot và lịch sử của đơn chính thức. Thao tác xóa đồng thời với tạo đơn được tuần tự hóa qua khóa yêu cầu. Nếu yêu cầu đã sửa hoặc đã tạo đơn, API từ chối xóa và giao diện cho tải lại.

## Kiểm chứng

Kiểm thử SQL dùng database tạm trên MySQL loopback riêng, bao gồm phân quyền, quyền sở hữu, snapshot, audit, giá thay đổi, tài khoản bị khóa, tồn kho/lịch và tạo đồng thời. Kiểm thử giao diện bao gồm xác nhận của nhân viên, lỗi thay đổi giá và điều hướng đến đơn quản trị.

Kiểm thử xóa bao gồm quyền của Admin/Sale, các trạng thái chưa tạo đơn, kiểm tra phiên bản, xóa các revision đi cùng, bảo toàn đơn chính thức và xóa/tạo đồng thời. Chrome kiểm tra xác nhận, giữ lại và xóa thành công qua API thật trên database kiểm thử cô lập. TypeScript hai phía và ESLint phần frontend thay đổi cũng được kiểm tra.
