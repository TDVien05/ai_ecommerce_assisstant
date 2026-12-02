# Kiểm thử và vận hành

## Kết quả của bản bàn giao

Đợt kiểm thử tổng chạy ngày 03/12/2026 tại `main` commit `b9394bc`, với cơ sở dữ liệu Docker tạm và dữ liệu tổng hợp.

| Kiểm tra | Kết quả | Phạm vi |
|---|---|---|
| Máy chủ | 310 đạt, 1 bỏ qua, 0 lỗi | Ca đăng ký, đăng nhập và demo chỉ chạy khi có `RUN_AUTH_INTEGRATION=1` và API thử đang lắng nghe cổng 4000. [Tệp test](../../server/test/registration.integration.test.js) |
| Migration | Đạt trên DB trống và khi nâng cấp | Kiểm tra phiên và tin nhắn của bản cũ vẫn đọc được sau khi thêm bộ nhớ và tóm tắt. [Migration](../../server/src/db/migrations/) |
| Giao diện | Build và lint đạt, 7 cảnh báo lint có sẵn | Kiểm tra Chromium sáng 1440 px và tối 800 px, gồm thẻ duyệt và mục Trí nhớ của trợ lý. |
| Kiểm thử nhiều lượt | 10/10 | Tham chiếu công cụ, tải lại, phiên mới, tin 10.000 ký tự, hai cửa hàng, duyệt và hoàn tác, tóm tắt nền, chế độ cơ bản khi AI lỗi, hai tab và xóa phiên. |
| AI thật | 5/5 | Mô hình nhận tham chiếu, đọc bối cảnh, nhớ sở thích ở phiên mới, từ chối lưu số tài khoản và nhắc lại mục tiêu từ một bản tóm tắt đã chuẩn bị. Lượt này xác minh việc đọc tóm tắt trong chat. Việc tạo tóm tắt với AI thật đã được thử riêng trong [PR #102](https://github.com/TDVien05/ai_ecommerce_assisstant/pull/102). |

## Chạy lại máy chủ trong Docker

Dùng một dự án Compose thử riêng từ thư mục gốc. Cấu hình này tạo PostgreSQL tạm trong mạng nội bộ và dùng AI giả lập. Lệnh dưới đây tạo thêm cơ sở dữ liệu `handover_test` trong dự án thử để bộ test máy chủ có dữ liệu độc lập với fixture trình duyệt. [Cấu hình Docker kiểm thử](../../docker-compose.e2e.yml)

```sh
docker compose -p flowy-handover -f docker-compose.e2e.yml up -d --build --wait db server client
docker compose -p flowy-handover -f docker-compose.e2e.yml exec -T db createdb -U test handover_test
docker compose -p flowy-handover -f docker-compose.e2e.yml exec -T server sh -c 'export DATABASE_URL="${DATABASE_URL%/*}/handover_test"; export TEST_DATABASE_URL="$DATABASE_URL" AI_MOCK=true AI_MOCK_SCRIPT=; npm run migrate && npm test -- --test-concurrency=1'
docker compose -p flowy-handover -f docker-compose.e2e.yml exec -T client sh -c 'npm run build && npm run lint'
```

Khi sửa một phần, có thể dùng cùng cơ sở dữ liệu thử rồi thay `npm test -- --test-concurrency=1` bằng `node --test` và tệp tương ứng.

| Phần đang sửa | Test nên chạy trước |
|---|---|
| Tóm lược công cụ và lịch sử | [assistant.context.test.js](../../server/test/assistant.context.test.js), [assistant.history.test.js](../../server/test/assistant.history.test.js) |
| Ngân sách và bối cảnh | [assistant.context-budget.test.js](../../server/test/assistant.context-budget.test.js), [assistant.snapshot.test.js](../../server/test/assistant.snapshot.test.js) |
| Phiên, khôi phục và nhiều lượt | [assistant.sessions.test.js](../../server/test/assistant.sessions.test.js), [assistant.memory.flow.test.js](../../server/test/assistant.memory.flow.test.js) |
| Trí nhớ dài hạn và tóm tắt | [assistant.memory.test.js](../../server/test/assistant.memory.test.js), [assistant.summary.test.js](../../server/test/assistant.summary.test.js) |
| Duyệt, hoàn tác và chế độ cơ bản | [assistant.approval.test.js](../../server/test/assistant.approval.test.js), [assistant.unavailable.test.js](../../server/test/assistant.unavailable.test.js) |

Khi xong, dọn đúng dự án thử đã tạo ở trên.

```sh
docker compose -p flowy-handover -f docker-compose.e2e.yml down --volumes
```

## Kiểm thử trên trình duyệt

[SETUP.md](../SETUP.md#kiểm-thử-đầu-cuối-trong-docker) hướng dẫn chạy bộ Chromium có sẵn trong repo. Đợt bàn giao cũng kiểm tra các bước bộ nhớ nhiều lượt sau đây. Dùng tài khoản thử và giao dịch tổng hợp để có dữ liệu đối chiếu.

1. Hỏi danh sách khoản chi, chọn một khoản rồi hỏi “cái đó là khoản nào?”. Tải lại trang giữa phiên và hỏi tiếp.
2. Lưu một sở thích ở **Cài đặt cửa hàng → Trí nhớ của trợ lý**. Mở Chat trung tâm và kiểm tra phiên mới vẫn thấy sở thích cùng bối cảnh cửa hàng.
3. Yêu cầu ghi một khoản chi. Kiểm tra dữ liệu trước duyệt, sau duyệt và sau hoàn tác. Hỏi trạng thái ở mỗi bước.
4. Gửi tin gần 10.000 ký tự. Với phiên dài, kiểm tra tác vụ tóm tắt chạy sau phản hồi và lượt sau còn mục tiêu cũ. Có thể hạ `ASSISTANT_HISTORY_TOKENS` trong môi trường thử để kích hoạt sớm.
5. Kiểm tra hai tài khoản thuộc hai cửa hàng riêng, hai tab trong cùng phiên, xóa một phiên và gửi tin khi AI tạm không khả dụng. Sau khi xóa phiên, kiểm lại mục trí nhớ đã lưu trong Cài đặt.

## Kiểm tra khi triển khai

- Xem trạng thái `features.ai` trong `/health` để biết máy chủ chạy mô hình thật, giả lập hay chế độ cơ bản. Khi có API và frontend ở hai nơi khác nhau, kiểm lại `VITE_API_BASE_URL`, `CORS_ORIGIN` và kết nối SSE. Các biến `VITE_` được đóng gói lúc build. [SETUP.md](../SETUP.md)
- Đọc các biến được hỗ trợ từ tệp mẫu. Cấu hình khóa ở môi trường triển khai và giữ nguyên `APP_ENCRYPTION_KEY` khi cập nhật hệ thống đã lưu mã Trang hoặc khóa webhook. [Mẫu cấu hình máy chủ](../../server/.env.example) · [Mẫu cấu hình client](../../client/.env.example)
- Khi kiểm thử nhiều cửa hàng hoặc sửa ghi nhận thanh toán, dùng môi trường thử và theo dõi kết quả của webhook cùng trạng thái đơn. [Kiểm thử SePay](../PAYMENTS.md#test) · [Kiểm thử Messenger](../MESSENGER.md#kiểm-thử-trong-docker)
