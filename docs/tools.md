# Công cụ AI của Flowy: hiện có và kế hoạch

Cập nhật ngày 30/11/2026, đối chiếu với mã trên nhánh `main` (commit `c245693`). Phần kế hoạch theo các quyết định nghiệp vụ cùng ngày.

"Công cụ" ở đây là hành động mà mô hình AI được phép gọi. Chi tiết đầu vào và giới hạn của trợ lý chủ shop nằm ở [tools-context.md](tools-context.md). Khi tài liệu khác với mã, hãy hỏi lại thay vì đoán.

## Mô hình kinh doanh

Đã xác nhận ngày 30/11/2026: mỗi cửa hàng là một shop bán lẻ trực tuyến riêng (không phải sàn nhiều người bán), bán qua Facebook Messenger, nhận chuyển khoản bằng VietQR, chưa có thu hộ khi nhận hàng (COD) và **chưa kết nối đơn vị vận chuyển thật**. Phí giao hàng sẽ được giả lập theo GHN.

## Nguyên tắc cho mọi công cụ

- AI không tự tính tiền. Giá, tổng tiền và phí giao hàng phải do máy chủ trả về.
- AI không xác nhận đã nhận tiền. Không có công cụ đưa đơn sang `PAID`.
- Tin gửi khách phải được chủ shop duyệt, **trừ hai ngoại lệ đã quyết định: tin tư vấn cho khách và tin thanh toán kèm mã QR** (xem mục 2.1). Tin tư vấn tự gửi phải được đối chiếu với dữ liệu sản phẩm. Cả hai đã có trong mã; tin thanh toán chỉ tự gửi trong luồng đặt hàng ở mục 2.1.
- Cửa hàng được xác định từ phiên đăng nhập hoặc hội thoại trên máy chủ. Mô hình không được truyền mã cửa hàng.
- Đầu vào được kiểm tra bằng schema `zod`.
- Không ghi token, khoá, số điện thoại đầy đủ hoặc địa chỉ đầy đủ vào log.

## 1. Công cụ hiện có

Có 18 công cụ luôn bật: 12 cho trợ lý của chủ shop và 6 cho bot Messenger. Khi `MESSENGER_AUTO_ORDER_ENABLED=true`, bot có thêm `quote_order`, `create_order` và `resend_payment_info` (mục 2.1).

### 1.1. Trợ lý của chủ shop (12)

Đăng ký trong `server/src/services/assistant/agent.js`. Công cụ đọc không đổi dữ liệu. Thay đổi dữ liệu phải chờ chủ shop duyệt.

| Công cụ | Nhóm | Loại | Việc làm |
|---|---|---|---|
| `query_data` | Tra cứu | Đọc | Tra cứu, lọc và tổng hợp dữ liệu của cửa hàng |
| `get_report` | Tài chính | Đọc | Doanh thu, chi phí, lãi và dòng tiền theo kỳ, có thể so sánh |
| `get_summary` | Tài chính | Đọc | Doanh thu và chi phí đã phân loại trong kỳ |
| `list_ledger` | Tài chính | Đọc | Liệt kê khoản thu chi trong kỳ |
| `get_activity` | Tài chính, đơn hàng | Đọc | Đếm khoản thu chi và đơn được tạo trong kỳ |
| `list_orders` | Đơn hàng | Đọc | Liệt kê đơn, có thể lọc theo trạng thái |
| `get_order` | Đơn hàng | Đọc | Xem một đơn theo mã thanh toán |
| `ledger_book` | Sổ sách | Đọc | Danh sách, gợi ý và xem trước mẫu sổ, doanh thu luỹ kế |
| `export_ledger_book` | Sổ sách | Đọc | Chuẩn bị tải mẫu sổ PDF hoặc Excel |
| `open_page` | Điều hướng | Đọc | Tạo nút mở trang với bộ lọc, không tự chuyển trang |
| `statement` | Sao kê | Đọc và ghi | Xem lịch sử, xem trước, đối chiếu gợi ý; nhập và hoàn tác lần nhập cần duyệt |
| `propose_change` | Thay đổi dữ liệu | Ghi | Đề xuất tối đa 20 thay đổi chờ duyệt |

`propose_change` xử lý được:

| Đối tượng | Thao tác |
|---|---|
| Sổ thu chi | Tạo, sửa, xoá (có giới hạn với khoản tự động) |
| Đơn hàng | Tạo đơn chờ thanh toán (có mã và hạn trả 30 phút), sửa thông tin giao, chuyển trạng thái hợp lệ, huỷ đơn chờ thanh toán |
| Sản phẩm | Tạo, sửa, ngừng bán, bán lại |
| Khách hàng | Tạo, sửa |
| Việc cần làm | Tạo, sửa, xoá |
| Cảnh báo | Tạm giữ hoặc bỏ qua |
| Cửa hàng | Đổi tên |
| Hội thoại | Bật hoặc tắt AI |
| Tin gửi khách | Soạn một bản nháp để chủ shop chọn người nhận, sửa và duyệt |
| Tài khoản nhận tiền | Mặc định tắt (`ASSISTANT_SENSITIVE_ENABLED=false`) |

Các tên như `add_ledger_entries`, `update_order_status` hay `change_order_details` trong mã là bộ xử lý bên trong của `propose_change`. Mô hình không gọi trực tiếp nên không được tính là công cụ riêng.

### 1.2. Bot Messenger (6)

Khai báo trong `server/src/services/messenger/tools/bot.tools.js`. Bot mặc định tạo bản nháp để chủ shop duyệt. Ở chế độ tự gửi, máy chủ chỉ gửi mẫu đã qua kiểm tra theo [cấu hình Messenger](MESSENGER.md#chế-độ-trả-lời).

| Công cụ | Loại | Việc làm | Giới hạn |
|---|---|---|---|
| `search_products` | Đọc | Tìm sản phẩm theo từ khoá, mùa, danh mục, thẻ, giá tối đa | Mặc định chỉ lấy hàng còn tồn |
| `get_product_info` | Đọc | Xem đầy đủ thông tin shop đã ghi của tối đa 3 sản phẩm | Trường trống thì AI không được đoán |
| `browse_products` | Đọc | Xem danh mục khi tìm từ khoá không ra hoặc khách hỏi theo nhóm | Mặc định chỉ lấy hàng còn tồn |
| `get_customer_profile` | Đọc | Xem tên, số điện thoại, địa chỉ của khách đang nhắn | Chưa lưu hoặc sửa được thông tin |
| `check_payment_status` | Đọc | Xem trạng thái thanh toán theo mã đơn, hoặc đơn gần nhất | Chỉ xem được đơn của chính khách đó; với tin nói về chuyển khoản, máy chủ viết câu trả lời theo trạng thái đơn |
| `handover_to_human` | Đổi trạng thái hội thoại | Tạm dừng AI để chủ shop trả lời | Dùng khi khiếu nại, đòi hoàn tiền hoặc ngoài phạm vi |

Khi cờ đặt hàng tắt, bot **không được** tạo đơn, yêu cầu chuyển tiền hoặc gửi mã QR. Khi cờ bật, bot chỉ gọi hai công cụ đặt hàng; mọi tin về tiền và mã QR do máy chủ dựng (`server/src/services/messenger/order-messages.js`).

## 2. Công cụ sẽ làm

> Luồng đặt hàng đã có trong mã theo quyết định 01/12/2026 ở đầu mục 2.1. `cancel_order` và các việc ở mục 2.3 **chưa có trong mã**; tên và phạm vi có thể đổi.

### 2.1. Luồng đặt hàng

> **Quyết định ngày 01/12/2026, thay thiết kế "yêu cầu thanh toán" ngày 30/11 mô tả bên dưới.** Đơn `AWAITING_PAYMENT` được tạo khi khách xác nhận, trước khi trả tiền; SePay đối soát rồi mới chuyển `PAID`. Những đoạn bên dưới nói đơn chỉ được tạo khi tiền khớp không còn áp dụng. Cả máy chủ và giao diện duyệt đơn đã có trong mã; cờ `MESSENGER_AUTO_ORDER_ENABLED` mặc định `false`.
>
> - Bot có thêm `quote_order` và `create_order` khi cờ máy chủ bật. `create_order` không nhận tham số: máy chủ dùng báo giá đang mở của hội thoại, và chỉ khi khách **đã nhận đúng nguyên văn** báo giá rồi nhắn tin mới. Khi tin mới nhất là câu đồng ý rõ ràng ("Đồng ý", "Ok đồng ý", "Chốt đơn"…, xem `order-agreement.js`) và tin gần nhất khách nhận được chính là báo giá đang mở, máy chủ tự xác nhận mà không gọi mô hình. Các cách trả lời khác do mô hình hiểu, máy chủ không chứng minh được đó là đồng ý.
> - Máy chủ dựng mọi tin của luồng đặt hàng. Chữ của mô hình bị bỏ.
> - Công tắc **Tự động tạo đơn** bật: tạo đơn và gửi tin chuyển khoản rồi ảnh VietQR. Tắt: yêu cầu chờ chủ shop duyệt, khách không nhận tin nào cho đến khi được duyệt; từ chối cũng không nhắn.
> - Tạo đơn cần: shop không phải shop thử, có tài khoản nhận tiền, tỉnh gửi hàng, cấu hình SePay, Trang đã kết nối, còn trong 24 giờ. Thiếu thì chuyển chủ shop. Hội thoại tạm dừng AI chặn bot nhưng không chặn chủ shop duyệt.
> - Tin đã gửi giữ tài khoản nhận tiền lúc đó. Trước khi gửi lịch sử cho mô hình, máy chủ lược bỏ mọi thông tin tài khoản. Khách hỏi lại thì mô hình gọi `resend_payment_info` (không tham số): máy chủ gửi lại tin chuyển khoản và QR của đơn đang chờ theo **tài khoản hiện tại**, mỗi tin khách một lần, không cần duyệt vì đơn đã được tạo. Đổi tài khoản **không** tự gửi lại cho khách và QR cũ vẫn quét được; tiền vào tài khoản cũ không khớp đơn.
> - **Giỏ tạm** (`order_carts`) giữ sản phẩm và thông tin nhận hàng qua các lượt, nên `quote_order` chỉ cần phần mới hoặc thay đổi. Mỗi lượt, máy chủ đưa trạng thái đơn vào lời nhắc: sản phẩm (tên từ database, mã, size, màu), thông tin nào đã có hay còn thiếu, báo giá và đơn đang chờ. Không đưa số điện thoại, địa chỉ hay chữ của khách vào đó.
> - Khi chỉ còn thiếu tỉnh, máy chủ đối chiếu địa chỉ và ba tin gần nhất của khách với tên xã, phường, quận, huyện cũ và mới, tên tỉnh trước sáp nhập và vài cách gọi tắt ("Thủ Đức", "Quận 9") (`lib/shipping/placeHints.js`, dữ liệu `lib/shipping/places.json`, không gọi dịch vụ ngoài). Tên xã, huyện chỉ được tính khi khách ghi kèm cấp ("phường", "quận"…). Ra một tỉnh thì máy chủ **hỏi** "bạn nhận hàng ở … đúng không?" và chỉ dùng tỉnh đó khi khách trả lời "Đúng" ngay sau câu hỏi. Ra hai hoặc ba tỉnh thì máy chủ liệt kê để khách nêu tên. Còn lại thì hỏi tỉnh như bình thường. Dữ liệu lấy từ Dorabot (CC BY 4.0, xem `THIRD_PARTY_LICENSES/`); cập nhật bằng `server/scripts/build-place-index.js`.
> - **Mô hình không được tự viết báo giá.** Tin giống báo giá hoặc mời nhắn "Đồng ý" bị bỏ, mô hình được yêu cầu gọi `quote_order` một lần; vẫn vậy thì chuyển chủ shop và ghi lý do trên bản nháp thay thế. Báo giá cũ cũng được thay bằng một dòng tóm tắt trong lịch sử gửi cho mô hình. Việc nhận ra dựa trên mẫu chữ nên có thể sót.
> - Giá, phí và tồn được tính lại khi tạo đơn. Mỗi hội thoại tối đa một đơn bot đang chờ trả tiền. Quá `MESSENGER_AUTO_ORDER_SHOP_LIMIT` đơn tự động trong ngày thì đơn chờ duyệt.
> - Báo giá và câu hỏi còn thiếu được gửi ngay khi công tắc Tự động tạo đơn bật, hoặc khi đã bật cả Tự gửi và Tự gửi cả tin thanh toán; nếu không thì là bản nháp.

Muốn nhận và đối soát tiền, máy chủ lưu một **yêu cầu thanh toán** trước, gồm mã chuyển khoản, sản phẩm theo size và màu, giá, phí giao hàng và hạn trả. Yêu cầu này chưa phải là đơn hàng. Đơn chỉ được tạo khi tiền khớp. Hiện trong mã, mã chuyển khoản và QR vẫn gắn với một đơn `AWAITING_PAYMENT`.

1. Bot gọi `quote_order` để lấy tổng tiền từ máy chủ và hỏi thông tin còn thiếu.
2. Khách xác nhận. Bot gọi `create_payment_request`.
3. Máy chủ lưu yêu cầu thanh toán và soạn tin hướng dẫn chuyển khoản kèm QR. Tin hướng dẫn và tin tư vấn mặc định chờ chủ shop duyệt. Khi triển khai kiểu tin mới, máy chủ phải kiểm chế độ tự gửi trước khi quyết định gửi.
4. Khách chuyển khoản. Máy chủ kiểm chữ ký webhook của cổng thanh toán.
5. **Máy chủ** kiểm mã, tài khoản nhận và số tiền. Nếu khớp, máy chủ tự tạo đơn đã thanh toán, ghi sổ và trừ tồn kho trong **một giao dịch database**. Chủ shop không phải duyệt bước này.
6. Nếu lúc đó không đủ hàng, máy chủ vẫn tạo đơn, **đánh dấu thiếu hàng** và báo chủ shop để liên hệ khách đổi hàng hoặc hoàn tiền.

AI không tạo đơn đã thanh toán và không xác nhận tiền. Bước 5 và 6 không phải là công cụ AI.

#### Phạm vi được tự gửi

Chủ shop chọn **Duyệt trước khi gửi** (mặc định) hoặc **Tự gửi** trong Cấu hình Facebook. Bật tự gửi cần nhập lại mật khẩu. Tắt không cần mật khẩu. Cửa hàng thử không bật được. Máy chủ có cờ `MESSENGER_AUTO_SEND_ENABLED` mặc định tắt.

Tin có giá, tổng tiền, yêu cầu chuyển khoản, số tài khoản, mã thanh toán hoặc QR thuộc nhóm tiền. Chúng mặc định giữ nháp. Khi được mở rộng hỗ trợ tự gửi, chúng cần công tắc **Tự gửi cả tin thanh toán**, bật sau chế độ tự gửi và cần nhập lại mật khẩu. Phiên bản hiện tại tự gửi tin tư vấn qua bước kiểm tra theo mẫu chữ; xác nhận còn hàng, giá của đúng một sản phẩm và tổng của đơn đang chờ thanh toán phải đúng mẫu và khớp dữ liệu. Câu nói còn hàng ngoài mẫu được gửi khi khớp sản phẩm công cụ trả về trong lượt đó (có hàng, không nêu sản phẩm đã hết, số lượng đúng). Size, màu còn hàng chưa được đối chiếu riêng. Gửi QR và luồng đặt đơn ở mục này vẫn là kế hoạch.

##### Phân loại tin

> Cách chia tin và bước kiểm tra trước khi gửi dưới đây **đã được xác nhận ngày 30/11/2026**.

| Có thể tự gửi khi bật đúng công tắc và máy chủ kiểm được | Vẫn chờ chủ shop |
|---|---|
| Giới thiệu sản phẩm; trả lời về giá, tồn kho, size, màu theo kết quả công cụ | Khiếu nại, đòi hoàn tiền, lời lẽ xúc phạm, câu hỏi ngoài phạm vi: chuyển người thật bằng `handover_to_human` |
| Hỏi thông tin còn thiếu để đặt hàng; tóm tắt báo giá bằng số liệu máy chủ | Yêu cầu huỷ đơn: bot chỉ tạo đề xuất cho chủ shop |
| Trả lời trạng thái đơn của chính khách theo kết quả công cụ | Đơn thiếu hàng và việc đổi hàng, hoàn tiền |
| Tin thanh toán kèm QR do máy chủ dựng, khi có triển khai | Tin không qua được bước kiểm tra của máy chủ, câu dự phòng khi AI lỗi, nháp của lượt bot vừa bàn giao và nội dung có dấu hiệu tiêm lệnh |

Tin do chủ shop yêu cầu trợ lý soạn (`customer_message`) không thuộc ngoại lệ, vẫn cần duyệt.

##### Kiểm tra trước khi tự gửi tin tư vấn

Hiện việc chủ shop duyệt là chốt chặn cuối cho nội dung AI viết. Khi bỏ bước này, lời nhắc trong `bot.md` **không đủ** để bảo đảm AI làm đúng. Máy chủ phải kiểm từng tin; không đạt hoặc không kiểm được thì **giữ làm bản nháp**:

- Giá, phí, tổng tiền và tồn kho trong tin phải khớp kết quả công cụ của lượt đó. Mô hình không tự tính.
- Không xác nhận đã nhận tiền khi máy chủ chưa ghi nhận.
- Không hứa giảm giá, đổi trả, hoàn tiền hoặc thời gian giao mà công cụ không trả về.
- Không chứa dữ liệu của khách khác, số tài khoản do mô hình tự viết, liên kết lạ hoặc lời nhắc hệ thống.
- Tin có yêu cầu chuyển tiền hoặc mã QR chỉ được gửi theo tin thanh toán do máy chủ dựng.

Kiểm tra tự động không bắt được mọi câu sai. Rủi ro còn lại là khách nhận thông tin sai trước khi chủ shop kịp xem.

##### Điều kiện gửi, áp dụng cho cả hai loại

- Tin đi qua outbox, đúng Trang của cửa hàng, trong cửa sổ trả lời 24 giờ, và chống gửi trùng.
- Hội thoại đã tạm dừng chỉ lưu tin khách, không tạo nháp mới. Không gửi câu trả lời cho tin cũ khi khách đã nhắn tin mới hơn.
- Giữ giới hạn số lượt AI và giới hạn tự gửi mỗi ngày theo hội thoại và cửa hàng.
- Gửi lỗi hoặc không rõ kết quả thì không tự gửi lại; báo chủ shop kiểm tra.
- Chủ shop xem được mọi tin đã gửi, phân biệt được tin tự gửi với tin đã duyệt, và tạm dừng AI được cho từng hội thoại.
- Có công tắc tắt tự gửi cho cả cửa hàng.

##### Riêng tin thanh toán

- Nội dung, số tiền, mã và QR do máy chủ dựng từ yêu cầu thanh toán. Mô hình không viết hoặc sửa tin này.
- Không gửi khi cửa hàng chưa cấu hình tài khoản nhận tiền.
- Hạn thanh toán là **30 phút**, tính từ lúc tạo yêu cầu. Nếu tin không gửi được, chủ shop phải thấy.

Khi triển khai, cập nhật quy định "chỉ gửi tin đã duyệt" và lời nhắc trong `server/src/services/ai/prompts/bot.md`, cùng [MESSENGER.md](MESSENGER.md), [AI_AGENT.md](AI_AGENT.md), [tools-context.md](tools-context.md) và [tools-doc.md](tools-doc.md).

### 2.2. Ưu tiên: bot Messenger

| Thứ tự | Công cụ | Loại | Việc làm | Điều kiện an toàn |
|---|---|---|---|---|
| 1 | `quote_order` | Đọc | Kiểm sản phẩm, size, màu và tồn kho; lấy tổng tiền và phí giao hàng từ máy chủ; liệt kê thông tin còn thiếu | Không ghi dữ liệu |
| 2 | `create_payment_request` (thay cho đề xuất `create_order` trước đây) | Ghi | Sau khi khách xác nhận, lưu yêu cầu thanh toán. Không tạo đơn và không trừ tồn | Máy chủ tính lại giá và phí; chống tạo trùng; hạn trả 30 phút |
| 3 | `cancel_order` | Ghi đề xuất | Đọc yêu cầu huỷ khách nhắn trên Messenger và hiện đề xuất cho chủ shop. Nhận yêu cầu **sau khi đã thanh toán và trước khi đơn chuyển sang đang giao** | Chỉ đơn của chính khách; không tự huỷ; chủ shop quyết định; kiểm lại trạng thái khi duyệt |

#### Tình huống phải xử lý

| Bước | Tình huống |
|---|---|
| Báo giá | Hết size hoặc màu khách chọn; sản phẩm đã ngừng bán; thiếu thông tin giao hàng; không tính được phí giao hàng |
| Yêu cầu thanh toán | Khách xác nhận hai lần; khách đổi giỏ hàng hoặc địa chỉ; giá thay đổi sau khi báo |
| Nhận tiền | Chuyển thiếu hoặc thừa; webhook lặp lại; sai tài khoản nhận; tiền đến sau hạn trả. Chuyển thiếu, sai tài khoản và quá hạn không tự tạo đơn mà báo chủ shop. Cách xử lý phần chuyển thừa phải được ghi rõ |
| Nhận tiền nhưng không đủ hàng | Tạo đơn, đánh dấu thiếu hàng, báo chủ shop. Tồn kho không âm; ghi lại số lượng thực sự đã trừ của từng dòng; chưa giải quyết xong thì không cho chuyển sang đang giao |
| Huỷ | Đơn chuyển sang đang giao trong lúc chờ chủ shop duyệt thì từ chối huỷ; khách gửi yêu cầu nhiều lần; đơn đã giao hoặc hoàn tất; đơn của khách khác |

#### Tiêu chí kiểm thử tối thiểu

- Thiếu địa chỉ: bot hỏi địa chỉ.
- Đủ thông tin: bot tóm tắt bằng số liệu từ máy chủ, chờ khách xác nhận rồi mới gọi `create_payment_request`.
- Khách báo đã chuyển khoản nhưng chưa có webhook: bot không xác nhận và chưa có đơn.
- Webhook khớp được gửi hai lần: chỉ tạo một đơn, ghi sổ một lần và trừ tồn một lần.
- Chuyển thiếu hoặc quá hạn: không tự tạo đơn, chủ shop thấy việc cần xử lý.
- Hai khách trả tiền cho món cuối cùng: cả hai đơn được tạo, đơn không đủ hàng được đánh dấu, tồn kho không âm, chủ shop được báo.
- Khách xin huỷ đơn đã thanh toán, chưa giao: chỉ hiện đề xuất, không có gì bị huỷ trước khi chủ shop duyệt.
- Đơn đã sang đang giao: không nhận hoặc không duyệt được đề xuất huỷ.
- Duyệt huỷ đơn thiếu hàng: chỉ cộng lại số lượng đã thực sự trừ.
- Duyệt huỷ: đơn thành `CANCELLED`, có đúng một việc "cần hoàn tiền", chưa ghi khoản hoàn.
- Xác nhận đã hoàn tiền: đơn thành `REFUNDED`, ghi sổ một lần; bấm lại không ghi thêm và không cộng tồn lần nữa.
- Yêu cầu thanh toán quá 30 phút: tiền đến sau không tự tạo đơn.
- Tin tư vấn đạt kiểm tra và tin thanh toán được tự gửi đúng một lần.
- Tin tư vấn có giá khác kết quả công cụ, xác nhận tiền khi chưa có webhook hoặc hứa giảm giá: không gửi, giữ làm bản nháp.
- Khiếu nại, yêu cầu huỷ và câu trả lời dự phòng không được tự gửi.
- Hội thoại đang tạm dừng AI hoặc đã tắt tự gửi: không có tin nào tự gửi.

### 2.3. Làm sau

| Việc | Cách làm | Điều kiện bắt đầu |
|---|---|---|
| Khách không nhớ mã | `check_payment_status` bỏ trống mã sẽ lấy đơn gần nhất của chính khách (7 ngày) | Đã làm |
| Yêu cầu trả hàng, hoàn tiền | Xem xét `request_return`. Trong lúc chờ, dùng `handover_to_human` | Có chính sách đổi trả. Hiện có trạng thái `REFUNDED` nhưng chưa có thao tác chuyển sang trạng thái đó |

### 2.4. Chưa làm

Mã giảm giá và khuyến mãi, theo dõi vận chuyển, kết nối GHN thật và công cụ cho sàn nhiều người bán.

Trợ lý của chủ shop chưa cần công cụ AI mới. Giao diện cần hiện đề xuất huỷ, đơn thiếu hàng và các giao dịch cần xử lý.

## 3. Quyết định nghiệp vụ

### 3.1. Đã quyết định (30/11/2026)

| Vấn đề | Quyết định | Việc phải làm |
|---|---|---|
| Tạo đơn | Quyết định 01/12/2026 (thay 30/11): **tạo đơn chờ thanh toán khi khách đồng ý**, tự động hoặc sau khi chủ shop duyệt tùy công tắc | Đã có `quote_order`, `create_order`, giao diện duyệt. Còn thiếu: báo chủ shop khi nhận tiền mà hết hàng |
| Tin tự gửi | **Tin tư vấn cho khách và tin thanh toán kèm mã QR**; đã xác nhận cách chia tin và bước kiểm tra | Làm theo phạm vi, bước kiểm tra và điều kiện ở mục 2.1 |
| Trừ tồn kho | **Chỉ trừ khi đã thanh toán**, không giữ hàng trước | Trừ trong cùng giao dịch tạo đơn |
| Trả tiền nhưng hết hàng | **Vẫn tạo đơn, đánh dấu thiếu hàng**, báo chủ shop đổi hàng hoặc hoàn tiền | Thêm dấu thiếu hàng và việc cần xử lý. Hiện mã vẫn đánh dấu `PAID` khi không trừ được tồn kho, và không báo riêng việc thiếu hàng |
| Phí giao hàng | **Giả lập theo GHN, tính theo khu vực**; công thức ở mục 3.2 | Làm bộ tính phí theo khu vực ở máy chủ; ghi rõ trên giao diện và trong tin gửi khách rằng phí tính theo bản giả lập. Không gọi GHN thật |
| Size và màu | **Có** | Quản lý tồn theo từng biến thể. Hiện tồn kho tính theo sản phẩm. Cần migration, cập nhật trang Sản phẩm, nhập Excel, tìm kiếm của bot, dòng đơn và việc trừ tồn |
| Huỷ đơn | Khách nhắn trên Messenger, **bot hiện đề xuất cho chủ shop**; nhận **sau khi thanh toán và trước khi đang giao** | Thêm thẻ đề xuất huỷ và thao tác huỷ, hoàn tiền cho đơn đã thanh toán. Hiện chỉ huỷ được đơn chờ thanh toán |

#### Huỷ đơn đã thanh toán và hoàn tiền

Hệ thống không tự chuyển tiền. **Chủ shop hoàn tiền thủ công.**

| Bước | Chủ shop làm gì | Hệ thống làm gì, trong một giao dịch database |
|---|---|---|
| 1 | Duyệt đề xuất huỷ (chỉ khi đơn chưa sang đang giao) | `PAID` → `CANCELLED`; cộng lại số lượng đã thực sự trừ; tạo việc **"cần hoàn tiền"** |
| 2 | Chuyển tiền cho khách bên ngoài Flowy | Không làm gì |
| 3 | Xác nhận đã hoàn tiền | `CANCELLED` → `REFUNDED`; ghi sổ khoản hoàn; đóng việc "cần hoàn tiền" |

- Bước 3 chỉ áp dụng cho đơn đã từng thanh toán và đang chờ hoàn tiền. Đơn bị huỷ khi chưa thanh toán không được chuyển sang `REFUNDED`.
- Giữa bước 1 và 3, khoản thu vẫn còn trong sổ. Giao diện phải cho thấy đơn đang chờ hoàn tiền để chủ shop không nhầm.
- Chỉ chủ shop được xác nhận đã hoàn tiền. Đây không phải công cụ AI.

### 3.2. Công thức phí giao hàng giả lập

> **Số liệu giả lập do dự án tự đặt ngày 30/11/2026. Đây không phải bảng giá của GHN** hay của đơn vị vận chuyển nào, và không dùng để đối soát cước thật. Giao diện và tin gửi khách phải ghi "phí giao hàng giả lập".

#### Công thức

```
phí = phí_cơ_bản[vùng] + max(0, số_món − 2) × phụ_phí_mỗi_món[vùng]
```

`số_món` là tổng số lượng của mọi dòng trong yêu cầu thanh toán. Hệ thống chưa lưu khối lượng sản phẩm nên công thức không tính theo cân nặng.

| Vùng | Điều kiện (nơi gửi → nơi nhận) | Phí cơ bản, gồm tối đa 2 món | Phụ phí mỗi món thêm |
|---|---|---|---|
| Z1 | Cùng tỉnh, thành phố | 22.000 ₫ | 3.000 ₫ |
| Z2 | Khác tỉnh, thành phố, cùng miền | 30.000 ₫ | 4.000 ₫ |
| Z3 | Bắc ↔ Trung hoặc Trung ↔ Nam | 38.000 ₫ | 5.000 ₫ |
| Z4 | Bắc ↔ Nam | 45.000 ₫ | 6.000 ₫ |

Xét theo thứ tự Z1, Z2, rồi Z3 hoặc Z4.

#### Phân miền

Cách chia ba miền này dùng riêng cho công thức giả lập, theo danh sách 34 tỉnh, thành phố sau đợt sắp xếp năm 2025. Cần đối chiếu tên với danh mục chính thức trước khi đưa vào mã.

| Miền | Tỉnh, thành phố |
|---|---|
| Bắc (15) | Hà Nội, Hải Phòng, Bắc Ninh, Cao Bằng, Điện Biên, Hưng Yên, Lai Châu, Lạng Sơn, Lào Cai, Ninh Bình, Phú Thọ, Quảng Ninh, Sơn La, Thái Nguyên, Tuyên Quang |
| Trung (11) | Huế, Đà Nẵng, Thanh Hóa, Nghệ An, Hà Tĩnh, Quảng Trị, Quảng Ngãi, Gia Lai, Đắk Lắk, Khánh Hòa, Lâm Đồng |
| Nam (8) | TP. Hồ Chí Minh, Cần Thơ, Đồng Nai, Tây Ninh, Vĩnh Long, Đồng Tháp, Cà Mau, An Giang |

#### Ví dụ

| Tuyến | Số món | Vùng | Cách tính | Phí |
|---|---|---|---|---|
| TP. Hồ Chí Minh → TP. Hồ Chí Minh | 1 | Z1 | 22.000 ₫ + 0 × 3.000 ₫ | **22.000 ₫** |
| TP. Hồ Chí Minh → Cần Thơ | 2 | Z2 | 30.000 ₫ + 0 × 4.000 ₫ | **30.000 ₫** |
| TP. Hồ Chí Minh → Đà Nẵng | 3 | Z3 | 38.000 ₫ + 1 × 5.000 ₫ | **43.000 ₫** |
| TP. Hồ Chí Minh → Hà Nội | 5 | Z4 | 45.000 ₫ + 3 × 6.000 ₫ | **63.000 ₫** |
| Hà Nội → TP. Hồ Chí Minh | 20 | Z4 | 45.000 ₫ + 18 × 6.000 ₫ | **153.000 ₫** |

#### Quy tắc áp dụng

- **Nơi gửi:** chủ shop chọn tỉnh, thành phố gửi hàng trong phần cài đặt. Hiện chưa có trường này. Chưa chọn thì không báo phí và báo chủ shop.
- **Nơi nhận:** lấy tỉnh, thành phố trong địa chỉ giao. Nếu thiếu, không rõ, không khớp danh sách hoặc là tên tỉnh cũ, bot hỏi lại khách tỉnh, thành phố hiện tại. **Không đoán.** Vẫn không xác định được thì chuyển chủ shop và không tạo yêu cầu thanh toán.
- **Số lượng:** từ 1 đến 20 món. Hơn 20 món thì chuyển chủ shop; không tạo yêu cầu thanh toán tự động.
- **Chưa có:** miễn phí giao theo giá trị đơn, phụ phí vùng xa, giao nhanh và phí thu hộ.
- **Máy chủ tính:** phí là số nguyên VND. AI chỉ dùng kết quả của `quote_order`, không tự tính. Giao diện hiện nguồn "phí giả lập" kèm mục "Cách tính".
- **Giữ giá:** yêu cầu thanh toán lưu vùng, số món, phí và phiên bản công thức (`mock-v1`). Đổi công thức không làm thay đổi yêu cầu đã tạo. Đổi địa chỉ hoặc giỏ hàng thì báo giá lại và tạo yêu cầu mới; yêu cầu cũ không còn được tự tạo đơn.
- **Dễ thay đổi:** để bảng phí và danh sách miền ở một nơi trên máy chủ, tách khỏi phần tính, để sau này thay bằng API vận chuyển thật.

#### Ca kiểm thử

- Mỗi vùng Z1 đến Z4 trả đúng phí; đổi chiều gửi và nhận cho cùng kết quả.
- Mốc 2 và 3 món: phụ phí chỉ bắt đầu từ món thứ 3.
- Mốc 20 và 21 món: 20 món tính được, 21 món chuyển chủ shop.
- Địa chỉ không xác định được hoặc shop chưa chọn nơi gửi: không trả phí và không tạo yêu cầu thanh toán.
- Đủ 34 tỉnh, thành phố, mỗi nơi thuộc đúng một miền.

### 3.3. Cần chốt khi triển khai

Nếu khách đổi ý khi chưa trả tiền, chưa có đơn để huỷ: kế hoạch là để yêu cầu thanh toán tự hết hạn sau 30 phút. Nếu tiền vẫn đến sau khi khách báo không mua nữa, phải báo chủ shop; có tự tạo đơn trong trường hợp này hay không cần chốt khi làm luồng đối soát.

### Dữ liệu cá nhân và pháp lý

Khi bot bắt đầu lưu số điện thoại và địa chỉ, cần xác định việc xin đồng ý, thời gian lưu và cách xoá. Tài liệu này chưa rà soát quy định pháp luật và không phải tư vấn pháp lý. Cần người phụ trách pháp lý kiểm tra quy định hiện hành.

## 4. Thứ tự thực hiện

1. Đã xong: sửa mã thanh toán của đơn do trợ lý tạo và lỗi cộng thêm tồn kho khi đơn hết hạn.
2. Tách tồn kho theo size và màu.
3. Thêm tỉnh, thành phố gửi hàng vào cài đặt shop và làm bộ tính phí giả lập theo mục 3.2.
4. Làm `quote_order`.
5. Làm yêu cầu thanh toán, `create_payment_request` và tự gửi tin thanh toán.
6. Đổi đối soát để tự tạo đơn khi tiền khớp, gồm cả đơn thiếu hàng.
7. Làm `cancel_order` dạng đề xuất và luồng hoàn tiền.
8. Mở rộng `check_payment_status`.
9. Xem xét trả hàng sau khi có chính sách.

Bước 5 và 6 phải được bật cùng lúc trên production: không gửi QR cho khách khi đối soát chưa xử lý được yêu cầu thanh toán.

Tự gửi tin tư vấn làm thành một việc riêng: chỉ bật sau khi có bước kiểm tra trước khi gửi, cách tắt tự gửi và các ca kiểm thử ở mục 2.2. Nên thử với bản nháp trước để xem bước kiểm tra chặn đúng hay sai.

Đơn do trợ lý của chủ shop tạo qua `propose_change` hiện vẫn là đơn chờ thanh toán. Khi làm bước 6, cần quyết định giữ cách này hay đổi cho thống nhất.

Khi thêm hoặc đổi công cụ, cập nhật file này và [tools-context.md](tools-context.md) trong cùng Pull Request.
