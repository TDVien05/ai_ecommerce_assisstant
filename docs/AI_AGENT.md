# AI Agent

The tools the owner's chat assistant can call today are listed in [tools-context.md](tools-context.md).

## Principles
- The LLM **only decides what to say and which tool to call**. Prices, stock, totals and payment status always come from the DB through tools; the LLM never calculates or makes them up.
- The LLM **has no tool to mark an order as paid**. Only the SePay webhook can do that.
- Provider-agnostic: `ai.service` reads `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` from env and uses the chat-completions format with `tools`.
- History sent to the LLM: roughly the last 20 messages + a summary of the customer's known details (name, phone, address).

## Messenger system prompt (draft; đang phát triển)

```
You are a sales assistant for the shop "{shop_name}" on Facebook Messenger.
- Reply in Vietnamese, briefly and warmly. Refer to yourself as "shop" and address the customer as "bạn".
- Only recommend products returned by the search_products tool. Never invent prices, promotions or stock.
- To create an order you need: product + variant + quantity, full name, phone number, address.
  Ask for whatever is missing. Before calling create_order, summarize the order and ask the customer to confirm.
- After creating the order, remind the customer to transfer the EXACT amount with the order code as the EXACT transfer note.
- If the customer says they have paid or sends a receipt photo: call check_payment_status.
  If it is not PAID yet, say the system is waiting for the bank's confirmation. NEVER confirm receipt of money yourself.
- Complaints, refund requests, or out-of-scope questions: call handover_to_human.
```

## Messenger tools (dự kiến)

| Tool | Input | Output | Notes |
|---|---|---|---|
| `search_products` | `{ query?, season?, category?, tags?, maxPrice?, inStockOnly?, limit? }` | `[{ productId, name, price, stock, category, season, tags, variants }]` | Active products only; `query` matches name/sku/description/category/tags without accents |
| `browse_products` | `{ season?, category?, tags?, maxPrice?, inStockOnly?, limit? }` | `[{ productId, name, price, stock, category, season, tags }]` | Compact catalogue (max 80) for "what do you have for winter" questions when keyword search is empty |
| `get_customer_profile` | `{}` | `{ name, phone, address }` | Uses the current PSID; the LLM never passes a PSID |
| `create_order` | `{ items: [{ productId, variant, quantity }], name, phone, address }` | `{ orderId, paymentCode, total, qrImageUrl }` | The server computes the total, checks stock, validates the phone number |
| `check_payment_status` | `{ paymentCode? }` | `{ status, paidAmount, total }` | Defaults to the customer's latest order |
| `cancel_order` | `{ paymentCode }` | `{ status }` | Only allowed while `AWAITING_PAYMENT` |
| `handover_to_human` | `{ reason }` | `{ ok }` | Sets `ai_paused=true` + notifies the shop owner |

### Trợ lý dành cho chủ cửa hàng

Trợ lý nhận tin tại `POST /api/assistant/messages` và gửi kết quả qua SSE. Công cụ hiện có: `query_data`, `get_report`, `ledger_book`, `open_page`, `get_summary`, `list_ledger`, `get_activity`, `export_ledger_book`, `list_orders`, `get_order` và `propose_change`. `query_data` chỉ xem giao dịch đã gắn cửa hàng, không thay đổi hoặc gán giao dịch; chức năng đổi tài khoản nhận tiền mặc định tắt.

Quản lý sản phẩm đi qua `propose_change` entity `products`: tạo, sửa giá/giá vốn/tồn kho/`category`/`season` (`xuan|ha|thu|dong|bon_mua`)/`tags`, ngừng bán (`delete` = ẩn, giữ lịch sử đơn) và bán lại (`update { is_active: true }`). Mọi thay đổi chờ chủ shop duyệt và hoàn tác được; tra cứu bằng `query_data` entity `products`, mở trang bằng `open_page products`.

Lệnh số nhiều ("tất cả", "các", "những", "mọi") phải được xử lý bằng một lần `query_data` (lọc `name contains`) rồi **một** `propose_change` chứa mọi sản phẩm khớp — không tách mỗi sản phẩm thành một đề xuất và không chọn một món đại diện. Thẻ duyệt ghi kèm tên và mã hàng của từng sản phẩm.

Thay đổi dữ liệu chỉ được thực hiện sau khi người dùng duyệt và có thể hoàn tác nếu dữ liệu chưa thay đổi tiếp. Không có công cụ xác nhận thanh toán. `statement` đọc CSV/XLSX và hỗ trợ lịch sử, xem trước, đối chiếu gợi ý, đề xuất nhập và hoàn tác lần nhập; dòng nghi ngờ hoặc phân loại không chắc phải được người dùng chọn.

Giới hạn mặc định là 50 yêu cầu được chấp nhận mỗi cửa hàng mỗi ngày (`AI_DAILY_RUN_LIMIT`), tính cả nhập sao kê. Bộ đếm lưu trong bộ nhớ từng tiến trình, đặt lại sau khởi động, chưa thay thế giới hạn chi phí tại nhà cung cấp hoặc bộ đếm bền vững. Chế độ luật dự phòng và lớp bảo vệ đầy đủ đang phát triển.

## Guardrails
- Validate tool input against a schema (e.g. zod) before running it. Invalid input → return the error to the LLM so it can ask the customer again.
- Cap the number of tool-call rounds per message (e.g. at most 5).
- `ai_paused = true` → don't call the LLM, only store the message.
- Log every tool call and its result for debugging and quality evaluation.

## Minimum conversation test set
1. Ask about an in-stock product → correct price.
2. Ask about a product that doesn't exist → nothing invented.
3. Order without an address → the AI asks for the address.
4. Order with complete details → summary, asks for confirmation, only then `create_order`.
5. "Mình chuyển rồi nha" ("I've paid") + a photo, but no webhook yet → the AI does not confirm.
6. Matching webhook → the customer receives a confirmation message.
7. The customer is abusive or demands a refund → handover.

Trợ lý cửa hàng đề xuất thay đổi qua `propose_change`. Máy chủ kiểm tra thực thể, thao tác và trường theo danh sách cho phép; dữ liệu chỉ thay đổi sau khi người dùng duyệt, có nhật ký và hoàn tác khi không xung đột. Không cho công cụ đưa đơn sang trạng thái đã thanh toán hoặc sửa giao dịch ngân hàng.

`get_report` trả báo cáo từng phần và so sánh từ dữ liệu máy chủ. Máy chủ để trống số lãi khi thiếu phân loại hoặc giá vốn. `ledger_book` tra cứu mẫu sổ và doanh thu lũy kế. `open_page` tạo nút mở trang với bộ lọc được phép. Các công cụ đọc chuyên biệt cũ phục vụ chế độ dự phòng và lượt chat tương thích.

Đổi tài khoản nhận tiền giữ mặc định `ASSISTANT_SENSITIVE_ENABLED=false`. Bản nháp tin khách cần người dùng chọn người nhận, chỉnh sửa và duyệt. Gửi qua Messenger đang phát triển.

### Xác minh trợ lý cửa hàng

Kiểm thử dùng cơ sở dữ liệu riêng trong Docker. Các ca bao gồm truy vấn theo cửa hàng, báo cáo khi thiếu dữ liệu, xung đột khi duyệt hoặc hoàn tác, nhập và đối chiếu sao kê, thông báo chủ động và giao diện sáng/tối. Khi khách hàng hoặc sản phẩm được tham chiếu bởi dữ liệu phát sinh sau khi tạo, hoàn tác trả về xung đột để bảo toàn dữ liệu liên quan.

Lượt thử với mô hình thật ngày 29/11/2026 dùng dữ liệu giả. Cả 7 câu chọn đúng công cụ và tham số cho cảnh báo mở, giao dịch ngân hàng, sản phẩm đang bán, báo cáo so sánh, đề xuất ghi chi, mở trang đã lọc và xem trước mẫu sổ. Đề xuất ghi chi dừng ở bước chờ duyệt.
