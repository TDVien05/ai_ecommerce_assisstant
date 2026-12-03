# AI Agent

The tools the owner's chat assistant can call today are listed in [tools-context.md](tools-context.md).

## Principles
- The LLM **only decides what to say and which tool to call**. Prices, stock, totals and payment status always come from the DB through tools; the LLM never calculates or makes them up.
- The LLM **has no tool to mark an order as paid**. Only the SePay webhook can do that.
- Provider-agnostic: `ai.service` reads `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` from env and uses the chat-completions format with `tools`.
- The owner's chat assistant and the Messenger bot use separate conversation histories.

## Messenger drafts

The bot uses the [Messenger prompt](../server/src/services/ai/prompts/bot.md) to draft customer replies. The owner can edit, approve or dismiss each draft. Only approved text goes to Meta. The bot keeps the last 20 messages as context and encloses customer text in a data marker.

| Tool | Input | Behavior |
|---|---|---|
| `search_products` | `{ query, limit? }` | Reads active products, prices, and stock for the shop. |
| `get_product_info` | `{ productIds }` (Messenger bot, 1–3) | Everything the shop recorded about these products: name, price, availability, colours, sizes and description. |
| `get_customer_profile` | `{}` | Reads the current customer's name, phone, and address. |
| `check_payment_status` | `{ paymentCode? }` | Looks up an order of the current customer and shop; without a code, the latest one from the last 7 days. For a message about money sent, the server drops the model's text and writes the reply from the order ([PAYMENT_ANTI_SCAM.md](PAYMENT_ANTI_SCAM.md)). The `vision` role only transcribes a requested transfer screenshot. |
| `handover_to_human` | `{ reason }` | Pauses the bot so the shop owner can take over. |

With `MESSENGER_AUTO_ORDER_ENABLED=true` the bot also gets three ordering tools. None takes an amount or an account, and none can mark an order as paid. Account details are removed from the chat history the model reads.

| Tool | Input | Behavior |
|---|---|---|
| `quote_order` | products, quantities, size, colour, recipient details | The server checks and prices the basket, adds the mock shipping fee, saves a quote and writes the message for the customer. |
| `resend_payment_info` | none | Sends the transfer details and QR of the unpaid order again, built from the shop's current receiving account. |
| `create_order` | none | Uses the open quote, only after the customer received it unchanged and sent a new message. Makes an `AWAITING_PAYMENT` order, or a request for the owner to approve. |

The server writes every message of this flow and drops the model's text. See [tools.md](tools.md), section 2.1. The owner approves waiting requests in the Messenger inbox.

### Auto-send

When the shop picks auto-send and `MESSENGER_AUTO_SEND_ENABLED` is on, **product advice written by the model** is sent without owner approval if it passes the content checks in `auto-reply-policy.js` and is verified against the product data (`grounding.js`: a word list for colours, materials, features and sizes, then a second model call that fails closed). When the model states something the data does not, the server writes the product information from the database instead; otherwise the text stays a draft. These checks reduce invented facts but cannot prove their absence. Money needs the payment toggle. The **payment message with a VietQR code built by the server** is not in code yet. See [MESSENGER.md](MESSENGER.md) and [tools.md](tools.md), section 2.1.

Planned bot tools: `quote_order`, `create_payment_request` and `cancel_order` (proposal only). None of them confirms a payment or creates a paid order.

### Trợ lý dành cho chủ cửa hàng

Trợ lý nhận tin tại `POST /api/assistant/messages` và gửi kết quả qua SSE. Công cụ hiện có: `query_data`, `get_report`, `ledger_book`, `open_page`, `get_summary`, `list_ledger`, `get_activity`, `export_ledger_book`, `list_orders`, `get_order` và `propose_change`. `query_data` chỉ xem giao dịch đã gắn cửa hàng, không thay đổi hoặc gán giao dịch; chức năng đổi tài khoản nhận tiền mặc định tắt.

Quản lý sản phẩm đi qua `propose_change` entity `products`: tạo, sửa giá/giá vốn/tồn kho/`category`/`season` (`xuan|ha|thu|dong|bon_mua`)/`tags`, ngừng bán (`delete` = ẩn, giữ lịch sử đơn) và bán lại (`update { is_active: true }`). Mọi thay đổi chờ chủ shop duyệt và hoàn tác được; tra cứu bằng `query_data` entity `products`, mở trang bằng `open_page products`.

Lệnh số nhiều ("tất cả", "các", "những", "mọi") phải được xử lý bằng một lần `query_data` (lọc `name contains`) rồi **một** `propose_change` chứa mọi sản phẩm khớp — không tách mỗi sản phẩm thành một đề xuất và không chọn một món đại diện. Thẻ duyệt ghi kèm tên và mã hàng của từng sản phẩm.

Thay đổi dữ liệu chỉ được thực hiện sau khi người dùng duyệt và có thể hoàn tác nếu dữ liệu chưa thay đổi tiếp. Không có công cụ xác nhận thanh toán. `statement` đọc CSV/XLSX và hỗ trợ lịch sử, xem trước, đối chiếu gợi ý, đề xuất nhập và hoàn tác lần nhập; dòng nghi ngờ hoặc phân loại không chắc phải được người dùng chọn.

Giới hạn mặc định là 50 yêu cầu được chấp nhận mỗi cửa hàng mỗi ngày (`AI_DAILY_RUN_LIMIT`), tính cả nhập sao kê. Bộ đếm lưu trong bộ nhớ từng tiến trình, đặt lại sau khởi động, chưa thay thế giới hạn chi phí tại nhà cung cấp hoặc bộ đếm bền vững. Chế độ luật dự phòng và lớp bảo vệ đầy đủ đang phát triển.

#### Ngữ cảnh của trợ lý chủ cửa hàng

Tin nhắn đã lưu vẫn xuất hiện khi tải lại. Nút **Chat trung tâm** mở một cuộc trò chuyện mới. Lịch sử và tóm lược chỉ được dùng trong cùng phiên của cửa hàng. Phiên đã xóa không thể gửi tiếp.

Máy chủ lấy tối đa 60 tin gần nhất. Tóm lược công cụ giữ dữ liệu có cấu trúc và mã cần để tham chiếu, rồi đưa vào ngữ cảnh dưới dạng văn bản có thẻ dữ liệu. Trạng thái đề xuất được lấy ở thời điểm đọc. Tin lỗi và tin gián đoạn được bỏ qua. Chi tiết các trường được giữ nằm trong [tài liệu công cụ](tools-context.md).

Máy chủ giữ các lượt gần nhất trong ngân sách lịch sử (`ASSISTANT_HISTORY_TOKENS`, mặc định 6.000) và rút gọn từng tin cũ (`ASSISTANT_MESSAGE_TOKENS`, mặc định 1.500). Lời nhắc, định nghĩa công cụ và tin hiện tại cùng được tính vào `AI_CONTEXT_LIMIT_TOKENS` (mặc định 32.000). Máy chủ dành 8.000 token cho công cụ và câu trả lời. Tin hiện tại được giữ nguyên khi vượt ngân sách. Giới hạn ước lượng áp dụng trước vòng công cụ.

Bối cảnh nghiệp vụ (`ASSISTANT_SNAPSHOT_ENABLED`, mặc định bật, và `ASSISTANT_SNAPSHOT_TOKENS`, mặc định 700) thêm số đếm, trạng thái và nhãn an toàn của cửa hàng. Khối này có thể chậm tối đa khoảng 30 giây. Nếu truy vấn không đáp ứng trong 1,5 giây, chat vẫn tiếp tục. Muốn nêu số liệu mới hoặc thay đổi dữ liệu, trợ lý phải tra lại qua công cụ.

Mục **Trí nhớ của trợ lý** trong Cài đặt lưu tối đa 30 sở thích và quy ước cho mỗi cửa hàng. Người dùng có thể thêm, sửa, xóa trực tiếp. Khi đề xuất qua chat, `propose_change` với thực thể `memory` chỉ dùng phần nội dung có trong tin nhắn hiện tại của chủ cửa hàng. Đề xuất ghi nhớ hoặc quên đều cần duyệt và có thể hoàn tác nếu mục chưa bị thay đổi. Xóa phiên chat giữ các mục đã lưu. Máy chủ chặn thông tin riêng nhận diện được, tên đầy đủ của khách đã có trong cửa hàng và các yêu cầu vượt quy tắc an toàn.

Các mục hợp lệ được nạp mới nhất trước trong `<tri_nho_chu_shop>`, giới hạn bởi `ASSISTANT_MEMORY_TOKENS` (mặc định 600) và ngân sách chung. Trợ lý tham khảo các mục khi xưng hô và trình bày.

Sau khi gửi câu trả lời, máy chủ có thể tóm tắt phần lịch sử cũ của phiên nếu phần chưa tóm tắt vượt 130% ngân sách lịch sử. Tóm tắt giữ mục tiêu, quyết định và việc đang dở trong `<tom_tat_phien>`. Khi khối này vào lời nhắc, các lượt đã tóm tắt được bỏ khỏi lịch sử gửi lại. Dữ liệu gốc vẫn nằm trong lịch sử chat. Mỗi tóm tắt tối đa 200 từ trong ngân sách `ASSISTANT_SUMMARY_TOKENS` (mặc định 700). Tác vụ dùng mô hình `AI_MODEL_CLASSIFY`, tối đa `ASSISTANT_SUMMARY_DAILY_LIMIT` lần mỗi cửa hàng mỗi ngày trên mỗi tiến trình (mặc định 20), cách nhau ít nhất 5 phút mỗi phiên và có hạn chờ 15 giây.

Máy chủ lọc dữ liệu riêng và số mới do mô hình thêm, đồng thời dựng lại từ tin gốc sau ba lần gộp liên tiếp để giảm sai lệch. Nếu hết giờ, gặp lỗi hoặc kết quả không hợp lệ, chat tiếp tục dùng lịch sử đã rút gọn. Xóa phiên cũng ngừng dùng tóm tắt của phiên đó.

## Care replies

After a completed order the server asks the customer how it went (see `MESSENGER.md`, "Chăm sóc sau đơn"). The model has one job there: `prompts/care.md` sorts the answer into `ok`, `issue`, `other` or `unclear` with a one-sentence summary for the owner. The customer text is passed as untrusted data, no tools are given, and every message to the customer is fixed server text.

## Guardrails
- Validate tool input against a schema (e.g. zod) before running it. Invalid input → return the error to the LLM so it can ask the customer again.
- Cap the number of tool-call rounds per message (e.g. at most 5).
- `ai_paused = true` → don't call the LLM, only store the message.
- Log operational metadata only. Keep customer message bodies and access tokens out of logs.

## Minimum conversation test set
1. Ask about an in-stock product → correct price.
2. Ask about a product that doesn't exist → nothing invented.
3. Order without an address → the AI asks for the address.
4. Order with complete details → summary with server figures, asks for confirmation, only then `create_payment_request` (planned). No order exists yet.
5. "Mình chuyển rồi nha" ("I've paid") + a photo, but no webhook yet → the AI does not confirm.
6. Matching webhook → the customer receives a confirmation message.
7. The customer is abusive or demands a refund → handover.
8. A matching webhook delivered twice → one order, one ledger entry, one stock decrement (planned).
9. Underpaid, or paid after the 30-minute deadline → no order is created; the owner sees a task (planned).
10. Two customers pay for the last item → both orders exist, the short one is flagged, stock never goes negative (planned).
11. Advice with a price that differs from the tool result, a payment confirmation without a webhook, or a promised discount → not sent, kept as a draft (planned).
12. Cancellation request on a paid order not yet shipping → proposal only; once it is shipping, it cannot be approved (planned).

Trợ lý cửa hàng đề xuất thay đổi qua `propose_change`. Máy chủ kiểm tra thực thể, thao tác và trường theo danh sách cho phép; dữ liệu chỉ thay đổi sau khi người dùng duyệt, có nhật ký và hoàn tác khi không xung đột. Không cho công cụ đưa đơn sang trạng thái đã thanh toán hoặc sửa giao dịch ngân hàng.

`get_report` trả báo cáo từng phần và so sánh từ dữ liệu máy chủ. Máy chủ để trống số lãi khi thiếu phân loại hoặc giá vốn. `ledger_book` tra cứu mẫu sổ và doanh thu lũy kế. `open_page` tạo nút mở trang với bộ lọc được phép. Các công cụ đọc chuyên biệt cũ phục vụ chế độ dự phòng và lượt chat tương thích.

Đổi tài khoản nhận tiền giữ mặc định `ASSISTANT_SENSITIVE_ENABLED=false`. Bản nháp tin khách cần người dùng chọn người nhận, chỉnh sửa và duyệt. Gửi qua Messenger đang phát triển.

### Xác minh trợ lý cửa hàng

Kiểm thử dùng cơ sở dữ liệu riêng trong Docker. Các ca bao gồm truy vấn theo cửa hàng, báo cáo khi thiếu dữ liệu, xung đột khi duyệt hoặc hoàn tác, nhập và đối chiếu sao kê, thông báo chủ động và giao diện sáng/tối. Khi khách hàng hoặc sản phẩm được tham chiếu bởi dữ liệu phát sinh sau khi tạo, hoàn tác trả về xung đột để bảo toàn dữ liệu liên quan.

Lượt thử với mô hình thật ngày 29/11/2026 dùng dữ liệu giả. Cả 7 câu chọn đúng công cụ và tham số cho cảnh báo mở, giao dịch ngân hàng, sản phẩm đang bán, báo cáo so sánh, đề xuất ghi chi, mở trang đã lọc và xem trước mẫu sổ. Đề xuất ghi chi dừng ở bước chờ duyệt.
