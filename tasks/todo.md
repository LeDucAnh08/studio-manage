# Checklist sửa nghiệp vụ in ảnh

Theo [plan.md](plan.md). Đã triển khai; xem [bằng chứng và giới hạn](print-business-fixes-verification.md).

## T1 — Fixture và tái hiện (S)
- [x] Tạo fixture MySQL disposable: admin/Sale/customer/inactive, snapshot, entitlement, lịch sử sản xuất; guard chặn DB chính.
- [x] Tái hiện ba lỗi bằng API; kiểm tra migration in ảnh và tính đầy đủ lịch sử.
- [x] Test thất bại đúng lỗi nghiệp vụ, không lỗi thiết lập.
Phụ thuộc: không. File: backend/tests/mysql-print-orders.cjs; package.json nếu cần. Kiểm chứng: focused test.

## T2 — Tra khách đặt hộ (S)
- [x] Dùng users.role_id; actor và khách phải active, đúng quyền.
- [x] Admin/Sale thành công theo quyền hiện hành; khách inactive/role khác bị chặn; customer không đặt cho người khác.
- [x] Retry không tạo đơn trùng, API/DTO giữ nguyên.
Phụ thuộc T1. File: backend/src/mysql/printOrders.ts và test mới. Kiểm chứng: API MySQL + build.

## T3 — Hoàn lượt theo lịch sử (M)
- [x] Một quy tắc chung cho status/cancel/expiry; khóa và cập nhật nguyên tử; dữ liệu thiếu phải báo kiểm tra.
- [x] Trước sản xuất được hoàn; printing → issue → cancel và printing → issue → received → cancel không được hoàn.
- [x] Hủy lặp/đồng thời/expiry không trả hai lần; lỗi giữa transaction rollback cả đơn và lượt.
Phụ thuộc T1. File: printOrders.ts, helper MySQL nếu cần, test mới. Kiểm chứng: API + số dư DB + build.

## Checkpoint P1
- [x] T2/T3 đạt; không hồi quy ownership, thanh toán, hủy trước sản xuất.

## T4 — Snapshot quyền lợi (M)
- [x] Bỏ fallback catalog ở yearbook/concept; giữ entitlement cũ; snapshot mới ghi rõ không có quà.
- [x] Test catalog tăng/giảm/tắt quà không đổi đơn cũ; snapshot thiếu/null/disabled không tự cấp quà.
- [x] GET/quote/create thống nhất; vẫn đặt in trả phí; retry không cấp trùng.
Phụ thuộc T1. File: printOrders.ts, yearbook.ts, conceptOrders.ts, test mới. Kiểm chứng: focused test và regression snapshot hai dịch vụ.

## T5 — Nghiệm thu (S)
- [x] Chạy build và test nêu trong plan, ghi pass/fail/skip trung thực.
- [ ] Smoke trình duyệt thật nối MySQL test chưa chạy; 4 component UI tests và API integration đã đạt, xem báo cáo.
- [x] Ghi bằng chứng và giới hạn dữ liệu lịch sử; chỉ đánh dấu hoàn tất sau kiểm chứng.
Phụ thuộc T2–T4. File: tài liệu nghiệm thu và checklist. Không mở rộng sửa ngoài ba lỗi.

