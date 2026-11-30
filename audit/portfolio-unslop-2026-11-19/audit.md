# Unslop — portfolio Yume Studio

Ngày: 19/11/2026. Màn: `/portfolio`. Trạng thái: đã chốt hướng và triển khai polish.

Áp dụng Unslop của Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.

## Bằng chứng

- [Desktop 1440px](before/portfolio-1440.jpg)
- [Điện thoại 390px](before/portfolio-390.jpg)
- [Kết quả trình duyệt](before/results.json): không lỗi JavaScript, không tràn ngang, không ảnh hỏng, không gọi API ghi dữ liệu.

Nguồn giao diện: `frontend/src/pages/PortfolioPage.tsx` và `frontend/src/styles/customer-portfolio.css`. Giữ các thay đổi giao diện đã có trong working tree.

## Audit theo signs.md

Mức độ: **light slop**, phù hợp polish. Bảng màu trắng–coral, font hiện có và ảnh thật đã tạo được nền tốt; giữ các phần và thứ tự của trang.

1. **Visual / spacing — phần Về Yume:** ảnh chụp desktop xuất hiện khoảng trống màu xám lớn dưới cụm ảnh; kiểm tra DOM sau đó xác nhận đủ 12 ảnh, nên khoảng trống trong ảnh chụp ban đầu có thể liên quan tới trạng thái tải/vẽ. Lỗi xác nhận được là logo hiển thị 298px dù JSX truyền 120, che nhiều nội dung. Cần giới hạn kích thước thực tế và cân chỉnh tỷ lệ lưới.
2. **Layout — hero mobile:** cả bốn chỉ số nằm trước ảnh, khiến ảnh chính xuất hiện muộn dù đây là portfolio nhiếp ảnh. Làm gọn khối chỉ số trong cùng phần hero; không di chuyển các phần của trang.
3. **Type — các chỉ số hero:** 21px/700 nặng hơn cần thiết; đề xuất 24px/500, tabular figures. Tiêu đề phần hiện đều 22px; có thể phân cấp rõ hơn ở 28px desktop và 24px mobile.
4. **Components / spacing — ba thẻ dịch vụ:** cùng một hộp và tiêu đề có thêm margin 16px bên trong padding làm nội dung trôi xuống; đưa tiêu đề về đầu khối, dùng khoảng cách 8/16/24px và đường viền yên hơn.
5. **Copy / trust — hero, Về Yume và nhận xét:** `50K+`, `5+`, `98%`, “hàng trăm lớp” và ba đánh giá 5 sao là nội dung cố định trong mã. Người dùng đã xác nhận đây là dữ liệu được xác thực và yêu cầu giữ lại. Hai số lớp/trường tiếp tục lấy từ API aggregate.
6. **Copy — hero:** lời giới thiệu dài và dùng nhiều ngôn ngữ quảng bá chung; có thể rút gọn bằng các thông tin hiện có: chụp ảnh/video kỉ yếu cho lớp 12 và sinh viên năm cuối.

Không thấy gradient màu, glow, emoji trang trí, hiệu ứng lặp hay hình minh họa giả cần loại bỏ. Logo là tài sản thương hiệu thật và phải giữ. Không tạo ảnh thay thế ảnh studio.

## Hướng đề xuất — năm dòng

- **Sản phẩm:** portfolio giúp lớp 12 và sinh viên năm cuối xem ảnh kỉ yếu của Yume trước khi chọn dịch vụ.
- **Tính cách:** trẻ, gần gũi, điềm tĩnh.
- **Thế giới:** sân trường, áo dài, áo tốt nghiệp và ánh sáng tự nhiên; giữ trắng, màu mực và coral hiện có.
- **Điểm nhấn:** cụm ba ảnh hero và lưới ảnh kỉ yếu trong phần Về Yume; màu sắc nằm trong ảnh.
- **Dấu riêng:** dấu Yume nhỏ ở mép cụm ảnh, để gương mặt và khoảnh khắc trong ảnh được nhìn rõ.

## Giới hạn

Giữ đăng nhập bắt buộc trước các đường dẫn dịch vụ, menu theo session, API aggregate ẩn danh và nội dung chỉ dành cho tài khoản. Không thay đổi booking, quyền truy cập hay hồ sơ nhiếp ảnh gia. Các selector chung trong `customer-portfolio.css` còn phục vụ trang khác; thay đổi cần giới hạn dưới `.customer-portfolio`.

Unslop bước 4 yêu cầu: “Show the audit and the direction to the user and wait for their answer before editing”. Người dùng đã chọn “Tinh chỉnh theo hướng này” và xác nhận giữ số liệu/nhận xét trước khi thực hiện.

## Chín lượt tinh chỉnh

1. **Khoảng cách:** mobile dùng mép 20px, phần cách nhau bằng padding 40px, nhóm trong hero cách 24px. Gỡ khoảng thừa phía trên tiêu đề thẻ dịch vụ.
2. **Màu:** giữ trắng–coral và ba vai trò chữ của hệ thống. Thẻ dùng đường viền nhẹ, sao đánh giá dùng màu chữ phụ để ảnh dẫn mắt.
3. **Biểu tượng:** dùng Check/ArrowRight của Lucide ở 16px, stroke 1.5; giữ cách đọc nhãn cho công nghệ hỗ trợ.
4. **Nội dung:** rút ngắn giới thiệu hero và đoạn đầu Về Yume bằng các thông tin đã có. Giữ nguyên lời nhận xét, số liệu xác thực, danh sách dịch vụ và thứ tự các phần.
5. **Chữ:** giữ Inter Customer và tiêu đề hero 48/36px. Tiêu đề phần 28/24px, số liệu 24px/500 và tabular figures, tiêu đề thẻ 18px/500; đoạn văn có line-height 1.6.
6. **Bố cục:** trong hero mobile/tablet, ảnh nằm giữa giới thiệu và chỉ số; desktop giữ ảnh bên phải. Lưới Về Yume là 4×3 trên tablet/desktop, 3×4 trên mobile, đủ 12 ảnh.
7. **Chi tiết:** bo thẻ 12px, ảnh lưới 8px; logo 48×48px nằm dưới cụm ảnh, không đè lên gương mặt. Giữ focus bàn phím và nút đăng nhập/đặt lịch theo session.
8. **Hình ảnh:** giữ 15 ảnh thật hiện có (3 hero, 12 lưới), giữ srcSet và cập nhật sizes theo số cột mới. Không tạo ảnh AI, không có prompt tạo ảnh.
9. **Chuyển động:** không thêm animation; không có hiệu ứng lặp hay chuyển động trang trí cần thay thế.

## Kiểm chứng cuối

- 31 kiểm thử trong PortfolioPage và CustomerHeader qua, bao gồm gỡ đường dẫn dịch vụ khi session kết thúc.
- ESLint riêng PortfolioPage và Prettier trên hai tệp chỉnh sửa qua.
- TypeScript và production build qua; Vite vẫn có cảnh báo bundle/chunk có sẵn.
- Trình duyệt thật ở 320/390/768/1024/1440px: không tràn ngang; logo đúng 48px, nằm dưới ảnh; đủ 12 ảnh và bốn chỉ số. Ở màn một cột, ảnh nằm trước chỉ số.
- Không lỗi JavaScript, không gọi API ghi dữ liệu. Skip link vẫn nhận focus và Enter tới main; khách chưa đăng nhập chỉ có liên kết portfolio/login.
- Ảnh chụp sau: 15/15 ảnh đã tải xong. Mobile 390px: ảnh hero bắt đầu ở y426px.

Xem [so sánh trước/sau](comparison.html), [ảnh sau](after/portfolio-1440.jpg), [kiểm tra responsive](after/verification.json), [kiểm thử](tests.log).
