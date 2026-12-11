# ADR-049: Phản hồi chung cho album bàn giao kỉ yếu

Ngày: 2026-12-03. Trạng thái: Đã triển khai.

Khách gửi một nội dung phản hồi cho toàn album của bản bàn giao mới nhất qua `revision.request`, thay vì lưu góp ý trên từng ảnh. Giữ kiểm tra chủ đơn, trạng thái chờ nghiệm thu, phiên bản, idempotency và giới hạn 2.000 ký tự hiện có. Thợ xem phản hồi theo phiên bản tại màn hình nghiệm thu, chuyển về hậu kỳ và giao bản chỉnh sửa mới theo quy trình hiện có.

Album Drive không còn form, bộ lọc hoặc huy hiệu góp ý từng ảnh bàn giao. API MySQL và đường dẫn Mongo cũ từ chối ghi chú trên ảnh có phiên bản bàn giao lớn hơn 0; `canCommentDelivery` giữ trong DTO với giá trị `false` để tương thích. Không cần đổi schema hoặc di chuyển dữ liệu.

Ghi chú chọn ảnh gốc trước bàn giao, các ghi chú đã lưu trong dữ liệu cũ, bản bàn giao bất biến và đánh giá dịch vụ sau hoàn thành được giữ lại. Luồng phản hồi concept không thay đổi.

Kiểm tra hồi quy: các bộ `BookingAlbumPage`, `BookingDeliveryPage`, `PhotographerDeliveryWorkspace`, API `mysql-albums` và `mysql-yearbook`; kiểm tra trình duyệt khách/thợ trên desktop và mobile.

Kết quả: 28 kiểm thử frontend, 7 kiểm thử API album và 4 kiểm thử workflow MySQL đạt; Chrome đạt cả bốn trường hợp khách/thợ trên desktop/mobile bằng fixture cô lập (`ops/tests/yearbook-album-feedback-ui.cjs`). TypeScript hai phía, ESLint phần frontend thay đổi và build đều đạt. API cục bộ đã nạp build mới, health trả 200. Kiểm thử không ghi dữ liệu nghiệp vụ lên Railway và không khởi động MongoDB.
