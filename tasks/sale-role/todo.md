# Tiến độ Sale

- [x] Thêm chính sách quyền Sale 7 riêng, migration 003 và cơ chế nâng cấp bằng cấu hình hiện có.
- [x] Yêu cầu đặt hộ, bản gửi theo phiên bản và xác nhận đúng khách trong transaction checkout.
- [x] Nối form hiện có, danh sách/yêu cầu của khách, dashboard và quyền giao diện.
- [x] Kiểm thử SQL: quyền, điều phối, roster, checkout ba dịch vụ, stale revision/giá và retry/đồng thời.
- [x] Kiểm thử frontend/Chrome desktop/mobile, regression, TypeScript/lint/build.
- [x] Nâng cấp DB được chọn, khởi động API mới và kiểm tra sau nâng cấp; ghi kết quả cuối.

## Kết quả ngày 03/12/2026

- 7 ca tích hợp SQL Sale và 1 ca Chrome thực tế đều đạt trên database tạm riêng. Chrome dùng form kỉ yếu hiện có để Sale soạn/gửi, khách xem trên mobile và xác nhận thành đơn SQL thật; không có page error.
- 20 ca SQL regression kỉ yếu/concept/thuê/staff đạt. Các nhóm frontend liên quan đạt qua các lần chạy tập trung: form đặt 3 dịch vụ, role mới/role nghỉ, lớp, chi tiết đơn, sidebar, review yêu cầu và nháp theo khách. Tổng 160 ca frontend khác nhau; các lỗi selector ban đầu của test mới đã sửa và chạy lại đạt.
- TypeScript frontend/backend, backend build, frontend Vite build và diff whitespace check đạt. Lint file mới không lỗi; phần AuthContext có cảnh báo fast-refresh của export hook đã có từ trước. Vite vẫn có cảnh báo chunk/circular chunk hiện có, không thay cấu hình chia bundle trong công việc này.
- Migration 003 đã áp dụng lên `railway`, fingerprint `d84eb13247d4f9a8d720f2dbac26d0090200f8a24b76af4a1a9683ba1f6cf1bb`. Trước/sau: 37 users, 49 orders, 145 studentYearbook, 45 payments, 46 finance_transactions; không tạo tài khoản Sale hay đơn thử trên DB chính.
- API local 5002 đã chạy bản mới: health, roles (có Sale 7), dashboard Sale và danh sách yêu cầu đều HTTP 200 với Admin; anonymous proposal và unsigned SePay webhook đều 401. Worker hiện có giữ nguyên tiến trình; không đổi Redis/provider/email hoặc khởi động MongoDB.
- Bằng chứng riêng tư: `.workflow-tools/sale-role-rollout.json`, `sale-main-smoke.json`, `sale-role-browser/`. Lệnh chạy lại Chrome: `node ops/tests/run-sale-browser.cjs`; SQL Sale đã được thêm vào script `test:mysql`.
- Audit dependency chưa sạch: cảnh báo có sẵn và giới hạn được ghi ở [security-check.md](security-check.md); không nâng dependency ngoài phạm vi.
