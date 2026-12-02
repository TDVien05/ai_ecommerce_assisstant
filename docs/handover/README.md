# Bàn giao kỹ thuật Flowy

Tài liệu này dành cho người tiếp quản ứng dụng. Trạng thái và số liệu kiểm thử được đối chiếu trên `main` tại commit `b9394bc` ngày 03/12/2026.

## Bắt đầu ở đâu

1. Xem cách chạy ứng dụng, biến môi trường và cấu trúc kho mã trong [README gốc](../../README.md) và [SETUP.md](../SETUP.md).
2. Đọc luồng tin nhắn, công cụ, duyệt và bộ nhớ trong [Luồng trợ lý chủ cửa hàng](ASSISTANT.md).
3. Kiểm tra phiên bản bàn giao và tái hiện các tình huống chính theo [Kiểm thử và vận hành](VERIFICATION.md).
4. Khi sửa giao diện, đọc lần lượt [quy tắc giao diện](../design-system/AGENTS.md), [hệ thống thiết kế](../design-system/README.md) và [danh mục thành phần](../design-system/COMPONENTS.md).

## Phần đã bàn giao

| Phạm vi | Nội dung trên `main` | Mốc để xem thay đổi |
|---|---|---|
| Giao diện ứng dụng và đăng nhập | Tích hợp các trang nghiệp vụ, luồng đăng ký và đăng nhập. Bản triển khai mặc định gọi API thật. Cấu hình giả lập dùng cho phát triển tại máy. | [PR #16](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/16), [PR #19](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/19), [PR #74](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/74) |
| Trợ lý chủ cửa hàng | Nối chat với API và SSE, thêm công cụ đọc dữ liệu, truy vấn báo cáo và sổ, đề xuất thay đổi qua thẻ duyệt, nhập và đối chiếu sao kê, cảnh báo và thông báo chủ động. | [PR #24](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/24), [PR #28](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/28), [PR #41](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/41), [PR #44](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/44), [PR #45](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/45), [PR #50](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/50) |
| Hộp thư Messenger | Kết nối Trang Facebook theo cửa hàng, hiển thị hội thoại và bản nháp, gửi qua hàng đợi sau duyệt, kiểm tra điều kiện tự gửi và cập nhật hộp thư trực tiếp. | [PR #55](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/55), [PR #57](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/57), [PR #60](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/60), [PR #78](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/78), [PR #80](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/80) |
| Bộ nhớ chat | Giữ tham chiếu từ kết quả công cụ. Cắt lịch sử theo lượt và ngân sách. Nạp bối cảnh cửa hàng, sở thích qua các phiên và tóm tắt nền cho phiên dài. | [PR #95](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/95), [PR #96](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/96), [PR #97](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/97), [PR #98](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/98), [PR #101](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/101), [PR #102](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/102) |
| Tài liệu sản phẩm | Cập nhật README, ảnh landing và liên kết trang web. Bổ sung tài liệu API, lược đồ cơ sở dữ liệu và hành vi của trợ lý cùng các PR tính năng. | [PR #99](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/99), [PR #100](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/100) |

## Trạng thái và giới hạn còn lại

- Phần bộ nhớ chat đã merge và hoàn tất kiểm thử tổng. Phiên bản bàn giao có 310 ca máy chủ đạt, 1 ca xác thực bỏ qua theo cấu hình, 10/10 kịch bản Chromium và 5/5 tình huống với AI thật trên dữ liệu tổng hợp. Build, migration và lint đạt. Lint còn 7 cảnh báo có sẵn. [Kết quả và cách tái kiểm](VERIFICATION.md)
- Kết quả kiểm thử trên Docker xác nhận luồng ứng dụng. Việc nhận webhook và gửi tin trên một cửa hàng thật phụ thuộc cấu hình, quyền và thông tin của cửa hàng đó. Xem [kiểm tra Messenger trực tuyến](../MESSENGER.md#thử-trên-bản-online) và [quy trình kiểm thử SePay](../PAYMENTS.md#test).
- Hạn mức AI và tóm tắt tính theo từng tiến trình, đặt lại khi máy chủ khởi động. Tóm tắt là tác vụ nền. Khi không có bản tóm tắt hợp lệ, cửa sổ lịch sử tiếp tục hoạt động. Xem [ngữ cảnh của trợ lý](../AI_AGENT.md#ngữ-cảnh-của-trợ-lý-chủ-cửa-hàng).
- Đổi tài khoản nhận tiền qua trợ lý mặc định tắt. Truy vấn thanh toán chỉ đọc các giao dịch đã gắn cửa hàng. Xác nhận đã thanh toán thuộc đường xử lý webhook. Xem [quy tắc công cụ](../tools-context.md) và [cấu hình máy chủ](../../server/.env.example).
- Bộ đếm token của trợ lý là ước lượng trước vòng gọi công cụ. Kết quả tóm tắt phụ thuộc mô hình và có thể bỏ sót chi tiết. Khi cần số liệu hoặc trạng thái mới, trợ lý gọi công cụ tra lại dữ liệu. Xem [lắp ngữ cảnh](../../server/src/services/assistant/context/index.js) và [tác vụ tóm tắt](../../server/src/services/assistant/summary.service.js).

## Tài liệu theo phạm vi

| Khi cần | Đọc từ đây |
|---|---|
| Sửa landing và đăng nhập | [PublicPages.tsx](../../client/src/features/auth/PublicPages.tsx), [mô-đun landing 3D](../../client/src/features/auth/landing3d/), [route xác thực](../../server/src/routes/auth/auth.js) |
| Sửa sổ hay báo cáo trong ứng dụng | [LedgerPanel.tsx](../../client/src/features/ledger/LedgerPanel.tsx), [TemplatesPage.tsx](../../client/src/features/ledgerTemplates/TemplatesPage.tsx), [ReportsPage.tsx](../../client/src/features/reports/ReportsPage.tsx) |
| Tìm đúng lớp để sửa API | [Kiến trúc](../ARCHITECTURE.md#backend-layering), [hợp đồng API](../API.md), [lược đồ](../DATABASE.md) |
| Hiểu công cụ trợ lý có thể làm gì | [Danh sách công cụ](../tools-doc.md), [cấu trúc và ngữ cảnh công cụ](../tools-context.md) |
| Vận hành kết nối Facebook | [Messenger](../MESSENGER.md), [dịch vụ kết nối](../../server/src/services/messenger/connection.service.js) |
| Kiểm tra đơn, giao dịch và cảnh báo | [Thanh toán](../PAYMENTS.md), [đối soát](../payment-reconcile.md), [cảnh báo gian lận](../PAYMENT_ANTI_SCAM.md) |
