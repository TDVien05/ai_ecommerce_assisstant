# Tích hợp Messenger

Flowy nhận tin nhắn từ Trang Facebook, lưu hội thoại và soạn bản nháp. Chủ cửa hàng chọn người nhận và duyệt từng tin trong **Bot Messenger** hoặc **Chat trung tâm**. Hộp thư hiển thị kết quả nhận từ Meta. Bot tra cứu sản phẩm, hồ sơ khách và trạng thái đơn của khách hiện tại, đồng thời có thể chuyển hội thoại cho người thật.

## Cấu hình

| Nơi đặt | Thông tin | Mục đích |
|---|---|---|
| Máy chủ | `FB_APP_SECRET` | Xác thực chữ ký của webhook |
| Máy chủ | `FB_VERIFY_TOKEN` | Xác minh callback khi đăng ký webhook |
| Máy chủ | `APP_ENCRYPTION_KEY` | Giữ nguyên khóa dùng để mã hóa token của từng cửa hàng và giải mã khi gửi tin hoặc nhập lịch sử. |
| Máy chủ | `GRAPH_API_VERSION` | Phiên bản Graph API được ứng dụng Meta hỗ trợ |
| Máy chủ | `AI_DAILY_RUN_LIMIT`, `PROACTIVE_ENABLED` | Giới hạn lượt soạn của bot và bật nhắc nháp trong chat trung tâm |
| Frontend | `VITE_MOCK_API` không gồm `conversations` | Hộp thư Messenger mặc định dùng API thật |
| Cài đặt cửa hàng | Page ID và Page access token | Kết nối của cửa hàng đã đăng ký |

1. Thêm Messenger vào ứng dụng Meta, kết nối một Trang thử và lấy Page access token của Trang đó. Token cần đủ quyền `pages_messaging`, `pages_manage_metadata` và `pages_read_engagement` (thêm `pages_show_list` nếu lấy token qua danh sách Trang; nếu xin quyền qua Facebook Login for Business, Meta liệt kê thêm `pages_show_list` và `business_management`); người tạo token phải có quyền nhắn tin và kiểm duyệt trên Trang. Thiếu `pages_read_engagement`, bước **Lưu kết nối** bị Meta từ chối với mã 100. Sau khi cấp thêm quyền, tạo token mới vì token cũ không tự có quyền mới. [Tổng quan Messenger Platform](https://developers.facebook.com/documentation/business-messaging/messenger-platform/overview). Trang cần được đăng ký với ứng dụng ở các trường `messages` và `messaging_postbacks`. [Hướng dẫn webhook cho Trang của Meta](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-pages)
2. Áp dụng migration của máy chủ. Điền App Secret và Verify Token vào biến môi trường. Trong Meta, đặt callback HTTPS là `<địa chỉ API>/webhooks/messenger` và dùng Verify Token trùng với máy chủ.
3. Sau khi đăng nhập Flowy, mở **Cài đặt cửa hàng → Kết nối Trang Facebook**. Nhập Page ID, Page access token, mật khẩu tài khoản Flowy rồi bấm **Lưu kết nối**. Máy chủ tra danh tính token qua Meta, lưu token dạng mã hóa khi Page ID khớp và hiển thị tối đa bốn ký tự cuối. Cửa hàng dùng thử không thể cấu hình kết nối.
4. Mở **Nguồn dữ liệu → Messenger** để xem trạng thái, Page ID đã che và thời điểm nhận tin gần nhất. Khi gỡ kết nối, Flowy xóa Page ID và token của cửa hàng. Đổi và gỡ kết nối đều yêu cầu nhập lại mật khẩu.

## Nhận, duyệt và gửi

- Webhook kiểm chữ ký trên nội dung gốc, sau đó tách từng sự kiện và lưu theo `mid` hoặc khóa postback. Sự kiện lặp lại được bỏ qua. Trang xác định cửa hàng và mỗi hội thoại xác định một người nhận. Xem [hợp đồng sự kiện](events.md).
- Tin của khách được xử lý như dữ liệu bên ngoài. Bot lưu bản nháp mới vào `messenger_outbox`, thay thế bản nháp đang chờ của cùng hội thoại. Trạng thái tạm dừng AI và hạn mức theo cửa hàng được kiểm trước khi gọi mô hình.
- Chủ cửa hàng chỉnh và duyệt nháp trong hộp thư hoặc ngay trên thẻ chat. Gửi tin tự gõ cũng đi qua outbox. Hộp thư hiển thị tối đa 20 hội thoại và 20 mục lịch sử mỗi lần tải.
- Khi duyệt, máy chủ xét lần tương tác đến gần nhất đã xác minh thuộc đúng Trang. Flowy dùng cửa sổ trả lời 24 giờ. Tin mô phỏng và tin cũ thiếu dấu nguồn Trang không mở cửa sổ này. [Meta Page Messages](https://developers.facebook.com/docs/graph-api/reference/page/messages/)
- Máy chủ chỉ gọi Meta sau khi lượt duyệt đã commit và một tiến trình đã nhận quyền gửi. `SENT` cần mã tin của Meta. Lượt gửi bị từ chối có thể được thử lại thủ công từ hộp thư. Với kết quả chưa rõ, kiểm tra cuộc trò chuyện trên Facebook trước khi gửi lại. Tin đã gửi không thể hoàn tác.

| Trạng thái | Ý nghĩa |
|---|---|
| `DRAFT` | Chờ chủ cửa hàng duyệt |
| `APPROVED`, `SENDING` | Đã duyệt hoặc đang gửi |
| `SENT` | Meta xác nhận và Flowy đã lưu tin vào hội thoại |
| `FAILED` | Meta từ chối hoặc máy chủ chưa thể gửi |
| `UNKNOWN` | Kết quả chưa xác nhận, ví dụ mất kết nối hoặc thiếu mã tin |
| `REJECTED`, `EXPIRED` | Đã từ chối, bị thay bởi bản mới hoặc quá cửa sổ trả lời |

### Kế hoạch tự gửi (chưa có trong mã)

Quyết định ngày 30/11/2026: **tin tư vấn cho khách** và **tin thanh toán kèm mã QR** sẽ được gửi mà không chờ chủ cửa hàng duyệt. Tin tư vấn phải qua bước kiểm tra của máy chủ; không đạt hoặc không kiểm được thì vẫn là bản nháp. Khiếu nại, hoàn tiền, yêu cầu huỷ, thiếu hàng và câu trả lời dự phòng vẫn do chủ cửa hàng xử lý. Phạm vi, bước kiểm tra, điều kiện gửi và công tắc tắt nằm ở mục 2.1 của [tools.md](tools.md).

Cho đến khi tính năng này được triển khai, mọi mô tả "duyệt rồi mới gửi" trong tài liệu này vẫn đúng.

## Kiểm thử trong Docker

Từ thư mục gốc, chuẩn bị image một lần. Lần đầu có thể cần mạng để lấy image nền và các gói cài đặt.

```sh
docker compose -p flowy-messenger-test -f docker-compose.e2e.yml build
docker compose -p flowy-messenger-test -f docker-compose.e2e.yml pull db
```

Sau khi có image, các lệnh sau chạy trong mạng Docker nội bộ. PostgreSQL được giữ trong bộ nhớ. Các bài kiểm thử ký webhook bằng App Secret tạo riêng cho lần chạy và giả lập các yêu cầu Graph API.

```sh
docker compose -p flowy-messenger-test -f docker-compose.e2e.yml up -d --no-build --pull never --wait db server client
docker compose -p flowy-messenger-test -f docker-compose.e2e.yml exec -T db createdb -U test messenger_suite
docker compose -p flowy-messenger-test -f docker-compose.e2e.yml run --rm --no-deps --pull never -e DATABASE_URL=postgres://test:test@db:5432/messenger_suite -e TEST_DATABASE_URL=postgres://test:test@db:5432/messenger_suite -e AI_MOCK_SCRIPT= server sh -c 'npm run migrate && npm test -- --test-concurrency=1 test/messenger.*.test.js test/assistant.proactive.test.js test/assistant.sensitive.test.js'
docker compose -p flowy-messenger-test -f docker-compose.e2e.yml run --rm --no-deps --pull never e2e
docker compose -p flowy-messenger-test -f docker-compose.e2e.yml down --volumes
```

Bộ test kiểm tra webhook đúng và sai chữ ký, nháp chờ duyệt, tạm dừng AI, cách ly cửa hàng, token mã hóa, duyệt đồng thời, cửa sổ 24 giờ và cách xử lý lỗi. Bài trình duyệt ký một tin vào, kiểm nhắc ở chat, sửa và duyệt trong hộp thư, rồi duyệt một tin khác từ chat trung tâm. Meta giả lập phải nhận đúng một tin cho mỗi lượt duyệt.

## Thử trên bản online

1. Trên Railway, kiểm tra `FB_APP_SECRET`, `FB_VERIFY_TOKEN` và `APP_ENCRYPTION_KEY`. Xác nhận Meta đã đăng ký callback `https://flowy.api.vientruong.site/webhooks/messenger` cho Trang thử. Trên frontend, bảo đảm `VITE_MOCK_API` để trống.
2. Trong Flowy, kết nối Trang bằng tài khoản chủ cửa hàng đã đăng ký. Với ứng dụng Meta ở chế độ phát triển, dùng tài khoản được cấp vai trò thử để nhắn vào Trang. [Messenger Quick Start](https://developers.facebook.com/docs/messenger-platform/getting-started/quick-start)
3. Kiểm tra **Nguồn dữ liệu** đã ghi nhận thời điểm nhận tin. Trong **Bot Messenger**, xác nhận có tin đến và bản nháp chờ duyệt. Tài khoản thử chưa nhận phản hồi ở bước này.
4. Dùng **Từ chối** cho một bản nháp. Nhắn lại để tạo bản mới, chỉnh một câu rồi bấm **Duyệt và gửi**. Đối chiếu nội dung nhận được ở Facebook với nội dung đã duyệt và trạng thái **Đã gửi** trong Flowy.
5. Từ **Chat trung tâm**, yêu cầu soạn tin cho khách thử. Chọn đúng một hội thoại, chỉnh nội dung rồi duyệt. Kiểm tra trạng thái trên thẻ và xác nhận Facebook chỉ nhận một tin cho lượt duyệt đó.

## Nhập lịch sử có sẵn

Lệnh nhập lịch sử dành cho người vận hành và mặc định đọc tối đa 20 tin mỗi hội thoại. Cửa hàng cần kết nối Trang Facebook trong **Cài đặt cửa hàng** trước khi chạy. Lệnh chỉ dùng token đã mã hóa của Trang đó và cần đúng `APP_ENCRYPTION_KEY` để đọc token.

```sh
cd server
npm run backfill:messenger -- --shop <shop-uuid> --dry-run
npm run backfill:messenger -- --shop <shop-uuid>
```

Chế độ `--dry-run` kiểm tra số lượng mà không ghi dữ liệu. Luồng webhook tiếp tục nhận tin mới sau khi nhập.
