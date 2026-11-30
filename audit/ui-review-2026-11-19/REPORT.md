# Rà soát và cải tiến giao diện — 19/11/2026

Đợt này ưu tiên giao diện quản trị và các thành phần dùng chung, đồng thời chỉnh khả năng đọc của giao diện khách hàng và phân cấp tiêu đề portfolio. Giữ hệ thiết kế staff hiện có và bố cục đã duyệt trong AGENTS.md.

## Phương pháp và phạm vi

- **Taste Skill:** đối chiếu phân cấp chữ, mép nội dung, ảnh thật, khả năng đọc và trạng thái tương tác. Đây là polish ứng dụng hiện hữu; không áp quy tắc hero toàn màn hình hoặc dựng lại website theo template marketing.
- **Unslop:** giữ hướng thiết kế hiện có, sửa dấu hiệu nhiễu ở chữ, màu vai trò và kích thước thao tác. Tham khảo Unslop của Damir Sokolovsky, CC BY 4.0.
- **Hallmark:** dùng nhánh polish/app, kiểm tra nguồn, ảnh trước/sau và review độc lập. Không đổi theme hoặc xếp lại các màn đã được duyệt.

Hướng thiết kế: Yume quản lý công việc chụp ảnh cho studio và phục vụ khách đặt dịch vụ; rõ ràng, điềm tĩnh, ấm vừa phải. Ảnh thật mang cá tính của phần công khai, lịch và đơn mang nội dung của phần quản trị. Điều hướng yên tĩnh, focus rõ ràng, màu chỉ dẫn hành động hoặc trạng thái.

Ảnh trước được chụp từ ứng dụng chính tại localhost:4001 với dữ liệu studio_db: portfolio, đăng nhập, dashboard, danh sách đơn chụp/đơn thuê, lớp học, tài khoản, hai kích thước 1440/390 và tài khoản chế độ tối. Ảnh sau mở rộng thêm quản lý concept, trang phục, lịch và hồ sơ kỉ yếu. Ma trận responsive và kiểm tra tương tác riêng nằm trong `after/results.json`. Không xem ảnh chụp đại diện là chứng nhận đã kiểm tra mọi route, vai trò và trạng thái nghiệp vụ.

## Các phát hiện đã xử lý

| Vấn đề | Cải tiến | Tác động |
| --- | --- | --- |
| Chữ trắng trên nút khách hàng tương phản 3,52:1 | Chỉnh sắc hồng đỏ từ #ff385c sang #de2147, đạt 4,76:1; thêm hover riêng, giữ active/disabled | Các nút dùng CustomerButton và token khách hàng |
| Chữ phụ nhạt #929292 chỉ đạt 3,11:1 trên trắng | #6d6d6d đạt 5,17:1 trên trắng, 4,83:1 trên #f7f7f7 và 4,62:1 trên #f2f2f2 | Chữ phụ dùng token customer-muted-soft |
| Hàng bảng mở bằng chuột chưa mở được bằng bàn phím | Tab đến hàng; Enter/Space gọi đúng callback; không bắt sự kiện của nút bên trong | DataTable dùng onRowClick |
| Người dùng bàn phím phải đi qua menu trước nội dung | Thêm liên kết bỏ qua menu và đích main nhận focus | Staff Layout |
| Sidebar gọi scrollIntoView trên link, khiến Chrome đổi điểm bắt đầu Tab và bỏ qua skip link | Cuộn scrollTop của khung nav theo vùng nhìn thấy; không autofocus | Sidebar và mọi màn staff |
| Sửa/Xoá tài khoản rất nhỏ, font 12px và h-auto | Dùng staff-row-action sẵn có, chữ 14px; vùng chạm mobile ít nhất 44px | Trang Người dùng |
| Màu vai trò cầu vồng cạnh tranh với trạng thái | Badge vai trò trung tính, giữ màu ngữ nghĩa cho trạng thái | Bảng tài khoản và form phân quyền |
| Nhãn USERS/Role và nhãn phụ chữ hoa | Bỏ nhãn Users trùng nội dung, dùng “Vai trò”; kicker còn lại thành chữ phụ dưới tiêu đề; tiêu đề cột dùng chữ thường chuẩn | PageHeader, DataTable, UsersPage |
| Dashboard dùng nhiều mức đậm 650/700/750 | Thu gọn mức đậm về 500/600 và khoảng cách 8/24px | Giữ nguyên dashboard receipts-only, hai biểu đồ cạnh nhau |
| Nội dung staff có thể trải quá rộng trên màn hình lớn | Giới hạn nội dung con ở 1440px và căn giữa trong vùng làm việc | Staff shell, giữ sidebar 240px |
| Tiêu đề portfolio cùng cỡ với nhiều tiêu đề nội dung | Tiêu đề 36px mobile / 48px desktop, line-height 1,16; grid ảnh dùng minmax để co đúng | Chỉ portfolio, không đổi type scale các màn đặt dịch vụ |
| Modal và drawer dùng 100vw | Dùng phần trăm viewport container; popover dùng chiều rộng khả dụng do Radix cung cấp | Staff dialog, drawer và popover |

Các luật quyền, giao dịch, thanh toán, snapshot đơn, validation, API, dữ liệu, route và các mẫu hồ sơ đơn không được sửa trong đợt này. Các link Back giữ quy tắc không gạch chân hiện có.

## Kiểm chứng

- Production build TypeScript + Vite đã thành công. Build còn cảnh báo sẵn có về circular chunk, chunk lớn và dữ liệu Browserslist cũ.
- 31/31 kiểm tra component liên quan đã qua: bảng/form dùng chung, điều hướng sidebar, biên theme staff và kiểm tra mới cho Enter/Space/nút con trên DataTable.
- Hai assertion Sidebar trước đây chỉ kiểm tra đã gọi scrollIntoView được đổi thành kiểm tra mục đang chọn nằm trong khung nhìn và không gọi scrollIntoView. Việc thay đổi này bảo vệ lỗi thứ tự Tab vừa phát hiện; không bỏ kiểm tra quyền, menu hoặc logout.
- ESLint trên các file TSX chỉnh sửa và Prettier trên toàn bộ file chỉnh sửa đã qua.
- Hai kiểm tra cũ thất bại đã tái hiện trên bản HEAD nguyên gốc trong bản xuất riêng, không sửa test để làm xanh: `Breadcrumbs.test.tsx` mong “Chi tiết khách hàng” trong khi luồng đã đổi thành “Chi tiết lớp học”; `StaffFinanceDashboard.test.tsx` vẫn mong season trong lần retry của dashboard admin. Log: `baseline-tests.log`.
- Kết quả browser, lỗi JavaScript, tràn ngang và các kiểm tra tương tác được lưu tại `after/results.json`. Ảnh trước/sau nằm trong `before/`, `after/`; mở `comparison.html` để so sánh.

Trong lúc kiểm tra, MongoDB và backend local đã dừng. Đã khởi động lại đúng cài đặt MongoDB Windows hiện có cho studio_db tại 27020 và backend chính tại 5002; không seed và không đổi database/cấu hình.

## Kết quả công cụ và giới hạn

Hallmark static scan ban đầu báo 62 FAIL, 15 REFLEX, 1 WARN trên ba stylesheet; lượt sau báo 60 FAIL, 15 NOTE, 1 WARN. Đây không phải điểm chất lượng: 60 FAIL sau cùng đều thuộc gate token, phần lớn là custom property nằm sẵn trong selector theme có scope (`html:root[data-app-surface=staff]` và `.customer-tokens`) bị bộ dò nhận nhầm là màu ngoài token. Không sửa bộ dò hoặc cấu trúc theme chỉ để đạt điểm. Chưa thể ghi nhận Hallmark PASS.

Render tier của Hallmark không chạy vì thiếu puppeteer-core; không thêm dependency. Việc chụp và kiểm chứng thực tế dùng Playwright/Chrome đã có trong dự án. Không chạy gate landing-page của Taste để ép các bảng quản trị thành trang marketing.

Review độc lập: **ship**, 1 phát hiện đã xử lý, không còn phát hiện mở. Lỗi điểm bắt đầu Tab do scrollIntoView được sửa bằng cuộn container thay vì focus cưỡng bức. Đã xem lại ảnh light-theme, bảng tài khoản và form ở dark-theme; không phát hiện lỗi mới hoặc thay đổi bố cục đã duyệt.

Kiểm chứng browser cuối: Tab đầu tiên tới “Bỏ qua menu, đến nội dung”, Enter đưa focus vào main; hàng lớp mở bằng Enter và Back giữ query/list context, không gạch chân; nút tài khoản mobile 44×44px; drawer đóng bằng Escape và trả focus về nút mở; 18 tổ hợp responsive (ba route × sáu kích thước 320–1920px) không tràn ngang. Không có pageerror hoặc request thay đổi nghiệp vụ. Form thêm người dùng chỉ được mở và huỷ. Đây là kiểm chứng bằng dữ liệu thật trên ứng dụng chính sau khi dịch vụ được khôi phục.

## Những điểm cần xử lý tiếp theo

1. Portfolio đang có số liệu và lời chứng thực hardcode (`50K+`, `5+`, `98%`, ba trích dẫn). Chúng là nội dung đã có, được giữ nguyên; cần studio xác nhận nguồn trước khi dùng làm bằng chứng marketing.
2. Bảng Người dùng hiện hiển thị toàn bộ tài khoản. Tìm kiếm và phân trang sẽ hữu ích khi số lượng tăng; chưa thêm logic mới trong đợt polish này.
3. Nhãn “User mới” trong biểu đồ dashboard vẫn theo nội dung và kiểm tra đã có. Có thể chuẩn hóa thuật ngữ sang “Tài khoản mới” trong một thay đổi nội dung riêng kèm cập nhật kiểm tra tương ứng.
4. Cần kiểm tra toàn luồng khách đặt dịch vụ và thanh toán theo từng trạng thái nếu muốn nghiệm thu toàn bộ sản phẩm. Đợt này kiểm tra tính tương thích của lớp giao diện chung, không tạo đơn/thanh toán thử trên dữ liệu chính.
