# Tích hợp Messenger

Flowy nhận tin nhắn từ Trang Facebook, lưu hội thoại và soạn bản nháp. Bot mặc định chờ chủ cửa hàng duyệt. Chủ cửa hàng có thể bật tự gửi cho những câu trả lời đã qua kiểm tra. Tin soạn từ **Chat trung tâm** luôn cần chủ cửa hàng chọn người nhận và duyệt. Hộp thư hiển thị kết quả từ Meta.

## Cấu hình

| Nơi đặt | Thông tin | Mục đích |
|---|---|---|
| Máy chủ | `FB_APP_ID` | ID ứng dụng Meta dùng để kiểm tra Page token và xác nhận đăng ký webhook |
| Máy chủ | `FB_APP_SECRET` | Xác thực chữ ký của webhook |
| Máy chủ | `FB_VERIFY_TOKEN` | Xác minh callback khi đăng ký webhook |
| Máy chủ | `APP_ENCRYPTION_KEY` | Giữ nguyên khóa dùng để mã hóa token của từng cửa hàng và giải mã khi gửi tin hoặc nhập lịch sử. |
| Máy chủ | `GRAPH_API_VERSION` | Phiên bản Graph API được ứng dụng Meta hỗ trợ |
| Máy chủ | `AI_DAILY_RUN_LIMIT`, `PROACTIVE_ENABLED` | Giới hạn lượt soạn của bot và bật nhắc nháp trong chat trung tâm |
| Máy chủ | `MESSENGER_AUTO_SEND_ENABLED` | Mặc định `false`. Khi bản chạy có giá trị `false`, mọi tin bot chờ duyệt dù cửa hàng đã bật tự gửi |
| Máy chủ | `MESSENGER_AUTO_SEND_CONVERSATION_LIMIT`, `MESSENGER_AUTO_SEND_SHOP_LIMIT` | Số tin tự gửi tối đa mỗi ngày cho một hội thoại (mặc định 3) và một cửa hàng (mặc định 30). Số nguyên từ 0; để trống dùng mặc định, 0 thì không tự gửi. Đổi giá trị cần khởi động lại máy chủ |
| Máy chủ | `MESSENGER_AUTO_ORDER_ENABLED`, `MESSENGER_AUTO_ORDER_SHOP_LIMIT` | Cho bot nhận đơn (mặc định `false`) và số đơn tự tạo tối đa mỗi cửa hàng mỗi ngày (mặc định 30) |
| Frontend | `VITE_MOCK_API` không gồm `conversations` | Hộp thư Messenger mặc định dùng API thật |
| Cài đặt cửa hàng | Page ID và Page access token | Kết nối của cửa hàng đã đăng ký |

1. Thêm Messenger vào ứng dụng Meta, kết nối một Trang thử và lấy Page access token của Trang đó. Token cần đủ quyền `pages_messaging`, `pages_manage_metadata` và `pages_read_engagement` (thêm `pages_show_list` nếu lấy token qua danh sách Trang; nếu xin quyền qua Facebook Login for Business, Meta liệt kê thêm `pages_show_list` và `business_management`); người tạo token phải có quyền nhắn tin và kiểm duyệt trên Trang. Thiếu `pages_read_engagement`, bước **Lưu kết nối** bị Meta từ chối với mã 100. Sau khi cấp thêm quyền, tạo token mới vì token cũ không tự có quyền mới. [Tổng quan Messenger Platform](https://developers.facebook.com/documentation/business-messaging/messenger-platform/overview). Trang cần được đăng ký với ứng dụng ở các trường `messages` và `messaging_postbacks`. [Hướng dẫn webhook cho Trang của Meta](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-pages)
2. Áp dụng migration của máy chủ. Điền App Secret và Verify Token vào biến môi trường. Trong Meta, đặt callback HTTPS là `<địa chỉ API>/webhooks/messenger` và dùng Verify Token trùng với máy chủ.
3. Sau khi đăng nhập Flowy, mở **Cài đặt cửa hàng → Cấu hình Facebook**. Nhập Page ID, Page access token, mật khẩu tài khoản Flowy (hai ô sau có nút hiện/ẩn) rồi bấm **Lưu kết nối**. **Gỡ kết nối** nằm riêng bên dưới, cần nhập mật khẩu ở form trên; trạng thái mã truy cập và webhook hiện kèm chữ và ô màu. Máy chủ tra `/debug_token` để kiểm tra ứng dụng, Trang, quyền nhắn tin, quyền quản lý webhook và hạn của mã. Mã được lưu dạng mã hóa khi hợp lệ. Nếu chưa đặt `FB_APP_ID`, máy chủ xác nhận Page ID qua `/me` và giao diện báo chưa kiểm được quyền. Cửa hàng dùng thử không thể cấu hình kết nối.
4. Xem riêng ba trạng thái **Đã lưu kết nối**, **Mã truy cập hợp lệ** và **Đã đăng ký webhook** ở Cài đặt hoặc **Nguồn dữ liệu → Messenger**. Khi đăng ký webhook lỗi, Flowy giữ kết nối đã lưu và hiện **Thử đăng ký webhook**. Meta yêu cầu `pages_manage_metadata` và `pages_show_list` cho thao tác đăng ký và đọc trạng thái. Flowy xác nhận khi Meta trả đúng ứng dụng và đủ trường `messages`, `messaging_postbacks`. Nguồn dữ liệu còn hiển thị thời điểm nhận tin gần nhất. [Quyền của Page Subscribed Apps](https://developers.facebook.com/docs/graph-api/reference/page/subscribed_apps/)
5. Khi gỡ kết nối, Flowy xóa Page ID, token của cửa hàng và yêu cầu Meta gỡ đăng ký của ứng dụng trên Trang. Nếu Meta chưa xác nhận, giao diện báo để bạn kiểm tra lại trong Meta. Đổi và gỡ kết nối đều yêu cầu nhập lại mật khẩu.

## Chế độ trả lời

- **Duyệt trước khi gửi** là mặc định tại **Cài đặt cửa hàng → Cấu hình Facebook**. **Tự gửi** cần xác nhận mật khẩu và có nhật ký người đổi, thời gian, giá trị trước và sau. Chủ cửa hàng có thể tắt mà không nhập lại mật khẩu. Cửa hàng dùng thử giữ chế độ duyệt.
- **Tự gửi cả tin thanh toán** mặc định tắt và chỉ bật được sau khi lưu chế độ **Tự gửi**. Bật công tắc cần xác nhận lại mật khẩu. Khi tắt chế độ tự gửi, công tắc thanh toán cũng tắt.
- **AI tự tư vấn bằng lời của mình**, chỉ từ dữ liệu sản phẩm. Tin được tự gửi khi qua cả ba bước: bộ kiểm tra nội dung (dài quá 1.000 ký tự, liên kết, dãy từ 6 chữ số, thanh toán, hứa hẹn, giá và tồn không khớp dữ liệu hiện tại…), danh sách từ mô tả (màu, chất liệu, tính năng, size phải có trong dữ liệu sản phẩm) và một lượt AI thứ hai đối chiếu câu trả lời với dữ liệu (`grounding.js`). Không kiểm tra được thì coi như không đạt. Các bước này giảm mạnh nhưng không chứng minh được là không còn thông tin bịa. Giá cần bật công tắc tiền.
- Khi câu trả lời có thông tin ngoài dữ liệu, AI được yêu cầu viết lại một lần; vẫn vậy thì **máy chủ soạn tin thông tin sản phẩm từ database** (`product-info.js`: tên, giá, còn hay hết hàng, màu, size, mô tả; trường trống thì bỏ). Không xác định được sản phẩm thì giữ nháp. Log `failed the content check` ghi `reason`. Số tiền trong tin cũ được che trước khi đưa cho AI.
- Câu hỏi còn hàng hoặc giá của đúng một sản phẩm, và tổng tiền theo mã đơn, chỉ được tự gửi khi câu trả lời đúng mẫu và khớp dữ liệu mới nhất. Yêu cầu chuyển khoản, QR và số tài khoản vẫn cần chủ cửa hàng xem xét.
- Bước kiểm tra dựa trên mẫu chữ nên không bắt được mọi câu sai, ví dụ giá có trong kết quả công cụ nhưng gán nhầm sản phẩm. Khách có thể nhận câu sai trước khi chủ cửa hàng xem.
- Khiếu nại, hoàn tiền, hủy đơn, thiếu hàng, tin có dấu hiệu tiêm lệnh, lỗi AI và nội dung chưa kiểm chứng luôn chờ duyệt. Hội thoại đã tạm dừng chỉ lưu tin khách. Nếu chính lượt bot vừa bàn giao cho người thật, lượt đó vẫn có thể để lại một nháp chờ chủ cửa hàng duyệt.
- Giới hạn tự gửi mỗi ngày theo giờ Việt Nam mặc định là 3 lần mỗi hội thoại và 30 lần mỗi cửa hàng, đổi bằng `MESSENGER_AUTO_SEND_CONVERSATION_LIMIT` và `MESSENGER_AUTO_SEND_SHOP_LIMIT`. Hệ thống tính các lần đã bắt đầu gửi, kể cả kết quả lỗi hoặc chưa rõ, để tránh vượt hạn mức khi có nhiều yêu cầu đồng thời.

## Đặt hàng qua bot

Chỉ chạy khi `MESSENGER_AUTO_ORDER_ENABLED=true`. Luồng và điều kiện nằm ở mục 2.1 của [tools.md](tools.md). Để bật cho một cửa hàng:

1. Cấu hình tài khoản nhận tiền và secret webhook SePay ở tab **Cấu hình ngân hàng**, chọn tỉnh gửi hàng ở tab **Cấu hình cửa hàng**. Thiếu một mục thì bot chuyển yêu cầu đặt hàng cho chủ cửa hàng.
2. Kiểm tra giá, tồn kho, size và màu của sản phẩm.
3. Trong **Cấu hình Facebook → Chế độ trả lời**, chọn **Tự động tạo đơn** (cần mật khẩu) hoặc để tắt.
4. Khi tắt, đơn khách đã đồng ý hiện trong **Bot Messenger** với nhãn **đơn chờ xác nhận** và trong thông báo ở chat trung tâm. **Duyệt và tạo đơn** tạo đơn rồi gửi tin thanh toán; **Từ chối** không nhắn gì cho khách.
5. Thử bằng SePay Test mode trước khi nhận khách thật.


- Tin báo giá, câu hỏi thông tin còn thiếu, tin chuyển khoản và ảnh QR đi qua outbox với nguồn `order`. Chúng không qua bộ lọc tin tư vấn và không tính vào hạn mức tin tư vấn.
- Khi khách báo đã chuyển khoản hoặc gửi ảnh chuyển khoản (được shop xin, hoặc kèm lời báo đã chuyển), câu trả lời do máy chủ viết theo trạng thái đơn, gửi theo cùng công tắc. Sau khi nhận ảnh mà ngân hàng chưa báo tiền, bot tạm dừng ở hội thoại đó. Quy tắc ở [PAYMENT_ANTI_SCAM.md](PAYMENT_ANTI_SCAM.md).
- Model nhận 20 tin gần nhất của hội thoại, số tiền trong tin cũ bị che. Khi khách trả lời ngắn "có", "ok", "mua"… cho lời mời mua ở cuối tin trước: nếu bật tạo đơn mà model chưa gọi `quote_order` thì máy chủ yêu cầu lại; câu của model bị loại thì giữ bản nháp chờ chủ shop, không gửi lại thẻ sản phẩm.
- Ảnh QR chỉ được gửi sau khi tin chuyển khoản đã `SENT`. Tin lỗi hoặc chưa gửi nằm lại trong hộp thư để chủ cửa hàng gửi tiếp; đơn vẫn giữ nguyên.
- Mô hình tự viết báo giá thì tin đó bị bỏ, không thành bản nháp. Nếu yêu cầu viết lại vẫn không được, hội thoại chuyển cho chủ cửa hàng và hộp thư ghi lý do dưới bản nháp thay thế. Log: `bot wrote its own order message`.
- API cho chủ cửa hàng: `GET /api/messenger/conversations/:id/order-requests`, `POST /api/messenger/order-requests/:id/approve` và `/reject`.
- Bot lưu tên, số điện thoại và địa chỉ khách cung cấp. Không ghi các dữ liệu này vào nhật ký.

## Chăm sóc sau đơn

Chủ cửa hàng bật **chăm sóc khách hàng** cho từng hội thoại (mặc định tắt; nhân viên không bật được). Bật công tắc này là đồng ý để máy chủ tự gửi hai loại tin dưới đây, không qua bước duyệt, kể cả khi AI của hội thoại đang tắt. `MESSENGER_AUTO_SEND_ENABLED=false` chặn cả hai.

1. Khi đơn của khách chuyển sang **Hoàn tất**, máy chủ xếp một câu hỏi thăm (trong cùng giao dịch đổi trạng thái; hoàn tác thì bỏ). Tác vụ nền gửi mỗi phút.
2. Tin chỉ gửi được trong **24 giờ** kể từ tin cuối của khách. Quá hạn thì chưa gửi, báo chủ cửa hàng, và hỏi khi khách nhắn lại, khi hội thoại đã yên.
   Không gửi chen vào hội thoại đang dở (khách chờ trả lời, còn bản nháp hay báo giá đang mở), và chờ 2 phút sau tin cuối của cả hai bên. Quá 7 ngày thì hủy. Mỗi hội thoại chỉ có một câu hỏi đang chờ trả lời.
3. Tin khách gửi ngay sau câu hỏi được AI phân loại (`prompts/care.md`, vai trò `classify`, tính vào hạn mức ngày). Hài lòng: máy chủ gửi lời cảm ơn. Có vấn đề: gửi lời ghi nhận và tắt AI của hội thoại. Không hiểu được (ảnh, lỗi AI, hết hạn mức): không gửi gì, tắt AI. Không phải câu trả lời cho câu hỏi: bot xử lý như tin thường.
4. Báo cáo hiện trong hội thoại, ở nhãn trên danh sách, số trên thanh điều hướng và nhắc việc trong Chat trung tâm, đến khi chủ cửa hàng đánh dấu đã đọc.

Cả ba câu gửi khách do máy chủ viết sẵn trong `care.service.js`; AI không soạn tin cho khách ở luồng này.

## Xóa hội thoại

Chủ cửa hàng xóa được một hội thoại trong app: tin nhắn, bản nháp, đơn chờ xác nhận, giỏ hàng và báo cáo chăm sóc bị xóa vĩnh viễn; đơn hàng, khách hàng và sổ thu chi được giữ. Tin trên Facebook không bị xóa. Khách nhắn tiếp thì hội thoại mới được tạo, với chăm sóc đang tắt.

## Nhận, duyệt và gửi

- Webhook kiểm chữ ký trên nội dung gốc, sau đó tách từng sự kiện và lưu theo `mid` hoặc khóa postback. Sự kiện lặp lại được bỏ qua. Trang xác định cửa hàng và mỗi hội thoại xác định một người nhận. Xem [hợp đồng sự kiện](events.md).
- Tin của khách được xử lý như dữ liệu bên ngoài. Bot lưu bản nháp mới vào `messenger_outbox`, thay thế bản nháp đang chờ của cùng hội thoại. Trạng thái tạm dừng AI và hạn mức theo cửa hàng được kiểm trước khi gọi mô hình.
- Chủ cửa hàng chỉnh và duyệt nháp trong hộp thư hoặc ngay trên thẻ chat. Gửi tin tự gõ cũng đi qua outbox. Tin còn cụm “[giá cũ, cần tra lại]” không gửi được cho tới khi chủ cửa hàng thay bằng giá đúng. Hộp thư hiển thị tối đa 20 hội thoại. Khung tin nhắn tải 20 mục mới nhất; nút **Xem tin cũ hơn** tải thêm từ dữ liệu Flowy đã lưu, tối đa 1000 mục.
- Khi duyệt, máy chủ xét lần tương tác đến gần nhất đã xác minh thuộc đúng Trang. Flowy dùng cửa sổ trả lời 24 giờ. Tin mô phỏng và tin cũ thiếu dấu nguồn Trang không mở cửa sổ này. [Meta Page Messages](https://developers.facebook.com/docs/graph-api/reference/page/messages/)
- Máy chủ gọi Meta sau khi duyệt hoặc kiểm tra đủ điều kiện tự gửi, và một tiến trình đã nhận quyền gửi trong outbox. `SENT` cần mã tin của Meta. Hộp thư ghi **Đã tự gửi** cho tin bot được Meta xác nhận. Lượt gửi bị từ chối có thể được thử lại thủ công từ hộp thư. Với kết quả chưa rõ, kiểm tra cuộc trò chuyện trên Facebook trước khi gửi lại. Tin đã gửi không thể hoàn tác.

| Trạng thái | Ý nghĩa |
|---|---|
| `DRAFT` | Chờ chủ cửa hàng duyệt |
| `APPROVED`, `SENDING` | Đã duyệt hoặc đang gửi |
| `SENT` | Meta xác nhận và Flowy đã lưu tin vào hội thoại |
| `FAILED` | Meta từ chối hoặc máy chủ chưa thể gửi |
| `UNKNOWN` | Kết quả chưa xác nhận, ví dụ mất kết nối hoặc thiếu mã tin |
| `REJECTED`, `EXPIRED` | Đã từ chối, bị thay bởi bản mới hoặc quá cửa sổ trả lời |

### Phần tự gửi chưa có trong mã

**Tin thanh toán kèm mã QR** do máy chủ dựng chưa được triển khai. Phạm vi và điều kiện nằm ở mục 2.1 của [tools.md](tools.md).

## Tên và ảnh đại diện khách hàng

Flowy lấy `first_name`, `last_name` và `profile_pic` từ User Profile API bằng mã truy cập của Trang đang nhận tin. Meta yêu cầu Advanced Access của **Business Asset User Profile Access** qua App Review và giới hạn dữ liệu theo trạng thái đồng ý hoặc công khai của khách. Standard Access dùng để phát triển với tài khoản có vai trò trên ứng dụng. Việc nhắn tin được với tài khoản thử không xác nhận quyền lấy hồ sơ của khách ngoài nhóm đó. [User Profile API](https://developers.facebook.com/documentation/business-messaging/messenger-platform/identity/user-profile), [Business Asset User Profile Access](https://developers.facebook.com/documentation/development/features-reference/business-asset-user-profile-access), [Messenger Quick Start](https://developers.facebook.com/docs/messenger-platform/getting-started/quick-start).

Máy chủ làm mới hồ sơ trong nền sau khi lưu tin đến hợp lệ hoặc khi mở hộp thư. Flowy dùng chu kỳ 24 giờ để làm mới dữ liệu và thử lại sau lỗi. Meta cho biết URL ảnh hết hạn nhưng không công bố thời hạn cố định. Khi ảnh lỗi, giao diện hiện chữ cái đầu và có thể yêu cầu lấy lại một lần sớm trong chu kỳ nếu lần lấy trước thành công. Tên do chủ cửa hàng lưu và tên từ đơn hàng có ưu tiên cao hơn tên Facebook.

Hộp thư và thẻ chọn người nhận chỉ trả tên, URL ảnh và phiên bản ảnh theo cửa hàng và Trang hiện tại. Cửa hàng thử hiện chữ cái đầu. Ảnh hồ sơ không vào ngữ cảnh mô hình và tên, URL ảnh, mã truy cập không vào nhật ký làm mới hồ sơ.

## Cập nhật hộp thư

Hộp thư dùng luồng sự kiện có sẵn của trợ lý để nhận tín hiệu về tin mới, nháp, trạng thái gửi, trạng thái AI và tên hoặc ảnh đại diện. Tín hiệu chỉ gồm mã hội thoại và loại thay đổi của cửa hàng đang đăng nhập. Các API hộp thư cung cấp nội dung hiển thị. Khi tab hiển thị, Flowy làm mới nhẹ sau mỗi 12 giây để hỗ trợ mất kết nối hoặc nhiều tiến trình. Dữ liệu được đồng bộ ngay khi quay lại tab hoặc khi SSE kết nối lại. Các lượt tải lại nền không gọi AI hoặc Meta.

Hộp thư hiện ảnh khách gửi (chỉ từ `fbcdn.net`, `fbsbx.com`) và ảnh shop gửi kèm tin như mã QR; trình duyệt tải thẳng từ nguồn, không gửi referrer. Flowy chỉ lưu đường dẫn, nên ảnh khách gửi sẽ không xem được khi đường dẫn của Facebook hết hạn.

Danh sách xếp theo tin mới nhất và gắn nhãn tin chưa xem hoặc nháp chờ duyệt. Khung tin nhắn tự theo tin mới khi đang ở cuối. Khi đọc tin cũ, vị trí được giữ và có nút **Tin mới**. Nội dung đang soạn được giữ trong phiên mở hộp thư. Nếu bản nháp bị thay, chủ cửa hàng có thể lấy lại chữ đang sửa để dùng cho nháp mới hoặc tin mới.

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

1. Trên Railway, đặt `FB_APP_ID` cùng ứng dụng với `FB_APP_SECRET`, kiểm tra `FB_VERIFY_TOKEN` và giữ nguyên `APP_ENCRYPTION_KEY`. Xác nhận Meta đã đăng ký callback `https://flowy.api.vientruong.site/webhooks/messenger` và các trường nhận tin ở cấp ứng dụng. Trên frontend, bảo đảm `VITE_MOCK_API` để trống.
2. Trong Flowy, nhập lại Page access token trong **Cài đặt cửa hàng → Cấu hình Facebook** bằng tài khoản chủ cửa hàng đã đăng ký. Kiểm tra ứng dụng, Trang, các quyền và trạng thái đăng ký webhook. Với ứng dụng Meta ở chế độ phát triển, dùng tài khoản được cấp vai trò thử để nhắn vào Trang. [Messenger Quick Start](https://developers.facebook.com/docs/messenger-platform/getting-started/quick-start)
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
