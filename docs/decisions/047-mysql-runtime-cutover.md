# ADR-047: Chuyển runtime sang MySQL Railway

## Trạng thái và ngày

Accepted — 02/12/2026, Asia/Bangkok. Quyết định triển khai đã được người dùng phê duyệt; nghiệm thu vận hành được ghi riêng tại [tiến độ](../../tasks/mysql-refactor/todo.md).

## Bối cảnh

Người dùng đã yêu cầu triển khai kế hoạch refactor từ Atlas `studio_db` sang database `railway`, sau khi chốt thiết kế ADR-046. API, frontend, Redis và worker tiếp tục chạy local. Ngày 02/12/2026, người dùng yêu cầu gộp thông tin MySQL vào file `.env` hiện có.

## Quyết định

- Dùng MySQL Railway 8.4 tại `reseau.proxy.rlwy.net:28138/railway`, kết nối TLS có CA và ghim fingerprint theo server UUID/database. API/worker chọn persistence bằng `DB_ENGINE=mysql`; không dùng document store JSON hay lớp giả lập Mongoose.
- Dùng chung `backend/.env` cho runtime và công cụ migration. Không tạo lại `backend/.env.mysql`; mật khẩu, CA, snapshot và báo cáo có dữ liệu nguồn không đưa vào Git. Theo yêu cầu tiếp theo ngày 02/12/2026, giữ giá trị `MONGO_URI` dưới dạng comment và dừng Mongo Windows của dự án ở 27020, bảo toàn dữ liệu để khôi phục khi có yêu cầu. Giữ JWT secret, Drive/media và thông tin provider; Atlas giữ làm nguồn sao lưu, không còn là lựa chọn primary sau cutover.
- Giữ BullMQ trên Redis local 6385 với namespace MySQL theo fingerprint, barrier/worker ownership riêng. Giữ `EMAIL_ENABLED=false`, SePay provider Test/sandbox, `SEPAY_TEST_ON_MAIN_DB=true` và `SEPAY_TEST_ON_MYSQL=<fingerprint>`; không bật mô phỏng tiền nội bộ.
- Giữ URL, DTO, ID cũ/JWT, draft, Back context, quyền và snapshot tiền/điều khoản. Mỗi user có một role 0/1/3/6; admin tạo thợ trực tiếp. Không phục hồi Telegram, vai trò nghỉ hoặc seed đã xóa.
- Portfolio công khai cũ giữ `legacy_published`. Mỗi lần sửa công khai mới cần admin duyệt snapshot pending bất biến; sửa nháp tiếp không thay snapshot đã gửi hoặc bản công khai.
- Giữ baseline 001 bất biến; các gap phát hiện khi đối chiếu nguồn nằm trong 002. Không tắt FK/CHECK khi import. Kiểm tra từng trường/JSON, liên kết ID, số lượng và payment/finance trước khi mở ghi.
- Với đúng 8 category có creator đã xóa, giữ `created_by=NULL` và ID nguồn trong snapshot/báo cáo theo quyết định người dùng. Với đúng 15 ảnh gallery đã thiếu ở nguồn, giữ nguyên tham chiếu và báo thiếu. Danh sách phê duyệt riêng tư ghim fingerprint; orphan/file thiếu mới phải dừng để xử lý.
- Cutover có maintenance ngắn: dừng nguồn ghi, capture/đối chiếu snapshot, diễn tập 8.4, nạp và verify trước replay webhook. Maintenance nhận raw signed webhook vào journal fsync; replay chống trùng và ghim đúng đích trước mở listener.

## Các lựa chọn đã cân nhắc

1. Giữ Atlas làm primary: phù hợp lựa chọn cũ ADR-038 nhưng không đáp ứng yêu cầu chuyển MySQL đã phê duyệt.
2. Giữ file `.env.mysql` riêng: đã bỏ theo yêu cầu người dùng; một file `.env` tránh hai nơi cấu hình không đồng nhất. `DB_ENGINE` và fingerprint vẫn chặn chuyển nhầm đích.
3. Chuyển document thành JSON hoặc thay đồng loạt URL/ID: không chọn vì làm mất mục tiêu quan hệ hoặc phá luồng hiện có. JSON chỉ dùng cho nội dung biên tập và snapshot/chứng cứ có chủ đích.

## Hệ quả và phạm vi

- ADR này thay lựa chọn primary Atlas trong ADR-038 và giới hạn “chỉ thiết kế” của ADR-046; những quy tắc provider, bảo toàn nguồn và UI khác vẫn giữ hiệu lực.
- Cấu hình MySQL không tự đổi background mode hay provider. Không tự quay lại Mongo chỉ vì gặp lỗi; sau khi MySQL nhận ghi mới, đổi engine/URI đơn thuần không thể mang các thay đổi đó về Atlas.
- [Runbook](../database/mysql-cutover.md) ghi thao tác, kiểm chứng và rollback trước mở ghi. [Checklist](../../tasks/mysql-refactor/todo.md) phân biệt bằng chứng local, cloud và cutover; quyết định được chấp thuận không đồng nghĩa mọi kiểm tra đã hoàn tất.
