# Sale 7 và yêu cầu đặt hộ

Theo kế hoạch đã được người dùng chốt: Sale điều phối toàn bộ ba dịch vụ và toàn bộ đơn; được giao/nhận trả, sửa học sinh đúng giai đoạn; không ghi nhận/đối soát tiền. Sale soạn yêu cầu cho khách có tài khoản, khách xác nhận trên web trước khi tạo đơn. Không phục hồi Sale 2 hoặc seed cũ.

Triển khai theo thứ tự: quyền và migration cộng thêm; bản gửi bất biến và checkout atomic; UI reuse form và quyền thao tác; kiểm thử SQL/frontend/Chrome; nâng cấp schema được chọn và build/restart API. Không đổi cấu hình DB/provider/job. ADR-048 chứa hợp đồng quyền/API.
