# API

Base URL: `http://localhost:4000`. Uniform error response: `{ "error": { "code": "STRING", "message": "...", "details": [...] } }` (`details` only for validation errors). Every code and its HTTP status is listed in `server/src/errors/codes.js`; database and parser errors are mapped as described in `docs/ARCHITECTURE.md`, section "Errors".

## 1. Messenger webhook

### `GET /webhooks/messenger` — endpoint verification
Meta sends the query `hub.mode=subscribe`, `hub.verify_token`, `hub.challenge`.
If `hub.verify_token === FB_VERIFY_TOKEN` → return `200` with the value of `hub.challenge` as the body (plain text). Otherwise → `403`.

### `POST /webhooks/messenger` — receive events
- Header `X-Hub-Signature-256: sha256=<hex>`: HMAC-SHA256 of the **raw body**, keyed with `FB_APP_SECRET`. It must be verified on the raw bytes (use `express.raw()` or `express.json({ verify })` to keep the raw body); invalid signature → `403`.
- Return `200` immediately and process asynchronously.
- Payload: `{ object: "page", entry: [{ id: PAGE_ID, messaging: [{ sender: { id: PSID }, recipient: { id: PAGE_ID }, timestamp, message: { mid, text, attachments? } }] }] }`
- Ignore: `message.is_echo === true`, `delivery`/`read` events, already-processed `mid`s.
- The bot stores a draft for owner review. A new draft replaces the previous pending draft in the same conversation.

### Sending messages (outbound, Send API)
```
POST https://graph.facebook.com/{GRAPH_API_VERSION}/{PAGE_ID}/messages
Authorization: Bearer {PAGE_ACCESS_TOKEN}
{ "recipient": { "id": "<PSID>" }, "messaging_type": "RESPONSE", "message": { "text": "..." } }
```

## 2. SePay webhook

### `POST /webhooks/sepay`
- Header: `Authorization: Apikey <SEPAY_WEBHOOK_API_KEY>`; wrong → `401`.
- Sample body:
```json
{
  "id": 92704,
  "gateway": "Vietcombank",
  "transactionDate": "2024-07-02 11:08:33",
  "accountNumber": "1017588888",
  "code": "DH8F3K2A",
  "content": "DH8F3K2A chuyen tien",
  "transferType": "in",
  "transferAmount": 250000,
  "accumulated": 19077000,
  "subAccount": null,
  "referenceCode": "FT24012345678",
  "description": ""
}
```
- Success → `200 { "success": true }`. Reconciliation rules: [PAYMENT_ANTI_SCAM.md](PAYMENT_ANTI_SCAM.md).
- The event is stored in `webhook_events` before the response; processing continues in the
  background. A repeated `id` answers `200 { "success": true, "duplicate": true }` and is not
  processed again.

### `POST /webhooks/sim` — in-app simulator
- Header `X-Sim-Signature: sha256=<hex>`: HMAC-SHA256 of the **raw body** keyed with
  `SIM_WEBHOOK_SECRET`; wrong → `403` (a HIGH `fraud_checks` row is written, metadata only).
- Body is either a Messenger payload (`object: "page"`) or a SePay payload (`transferAmount`).
- It enters the same `ingest` pipe with `provider = "sim"`, so the same handlers run.
- See [events.md](events.md).

### `POST /api/dev/simulate-payment`
- Requires the shop JWT. Body `{ "orderId": "<uuid>" }`.
- Builds the SePay payload for that order (amount + `payment_code`) and pushes it through the
  simulator pipe. `202 { success, eventId, orderId, paymentCode, amount }`.

## 3. Dashboard REST API (`/api`, requires a signed-in account's JWT)

Mọi request (trừ đăng nhập, đăng ký, demo) kiểm tra tài khoản trong database: tài khoản đã xóa, bị khóa hoặc phiên đã bị kết thúc nhận 401. Tài khoản chủ cửa hàng (`OWNER`) dùng được mọi API. Tài khoản nhân viên (`STAFF`) chỉ dùng được:

- `GET /api/orders`, `GET /api/orders/:id`, `GET /api/orders/:id/payment`, `PATCH /api/orders/:id/status` (không được `CANCELLED`)
- `GET /api/products`, `GET /api/products/:id` (không có `cost`)
- `GET /api/alerts`, `GET /api/alerts/:id`
- hộp thư Messenger: xem và gửi tin, tạm dừng bot từng hội thoại, duyệt, từ chối, gửi lại tin nháp, xem và duyệt, từ chối đơn nháp (liệt kê từng đường dẫn trong `staffGate.js`)
- `GET /api/auth/me`, `POST /api/auth/password`

Còn lại trả 403 `FORBIDDEN`. Danh sách nằm ở `server/src/middlewares/staffGate.js`; API mới mặc định chỉ dành cho chủ cửa hàng.

### Nhân viên (chủ cửa hàng)

| Method | Path | Request → Response |
|---|---|---|
| GET | `/api/staff` | → `{ items: [{ id, email, name, disabled, createdAt }] }` |
| POST | `/api/staff` | `{ name, email, password }` (mật khẩu từ 8 ký tự) → 201 `{ item }`; 409 `EMAIL_EXISTS`; 403 ở cửa hàng dùng thử |
| PATCH | `/api/staff/:id` | `{ disabled }` → `{ item }`; kết thúc mọi phiên của người đó; 404 `STAFF_NOT_FOUND` |
| POST | `/api/staff/:id/password` | `{ password }` → 204; kết thúc mọi phiên của người đó |
| POST | `/api/auth/password` | `{ currentPassword, newPassword }` → `{ token }` mới; các phiên khác bị kết thúc. Cửa hàng dùng thử: 403 |

Đăng nhập vào tài khoản bị khóa (đúng mật khẩu) trả 403 `ACCOUNT_DISABLED`.

### Auth
| Method | Path | Description |
|---|---|---|
| POST | `/api/auth/login` | `{ email, password }` → `{ token }` |
| POST | `/api/auth/register` | `{ ownerName, shopName, email, password, acceptedTerms: true }` → `201 { token }`; duplicate email → `409 EMAIL_EXISTS` |
| POST | `/api/auth/demo` | No body → `{ token }` for the server-configured demo account; unavailable configuration → `503 DEMO_UNAVAILABLE` |
| GET | `/api/auth/me` | JWT required → `{ user: { id, email, ownerName, role: 'OWNER' | 'STAFF' }, shop: { id, name, isDemo } }` |

Login, registration and demo are public; `/me` requires `Authorization: Bearer <token>`. `ownerName` can be `null` for existing users. Registration requires nonempty owner and shop names (maximum 120 characters each), a valid email, acceptance of terms and a password of at least 8 characters and at most 72 UTF-8 bytes. Registration and demo are rate limited (`429 TOO_MANY_ATTEMPTS`); login has its own limiter. Demo credentials remain on the server.

### Assistant (planned)

`GET /api/assistant/stream` provides a JWT-protected SSE stream with a snapshot first and heartbeats every 20 seconds. `POST /api/assistant/messages` accepts `{ conversationId, text, attachments }`, persists the message and returns `200 { conversationId, session? }`. `conversationId: "hub"` starts a new central-chat session; `DELETE /api/assistant/sessions/:id` hides one from the history (`204`). Ledger write tools create proposals; they do not change the ledger until approval. `POST /api/assistant/steps/:id/answers` accepts `{ questionId, option }` and returns `204`; `POST /api/assistant/steps/:id/approve` returns `{ message }`; `POST /api/assistant/steps/:id/undo` returns `204`. The latter three never call the model. Repeated approval or undo returns `409 STEP_CONFLICT`; another shop's resources return `404`. Mỗi yêu cầu messages được chấp nhận tính một lượt theo cửa hàng, kể cả nhập sao kê; AI_DAILY_RUN_LIMIT mặc định 50 lượt/ngày theo giờ Việt Nam, vượt trả 429 AI_DAILY_LIMIT. Bộ đếm trong bộ nhớ từng tiến trình và đặt lại khi khởi động; chưa phù hợp để giới hạn chi phí bền vững trên nhiều máy chủ. Duyệt, trả lời câu hỏi và hoàn tác không tính lượt. Chế độ luật và guardrail đầy đủ đang phát triển. Upload CSV/XLSX và endpoint cảnh báo đã triển khai. See [ai-interface.md](ai-interface.md).

A customer-message step is approved with `{ messageDraft: { conversationId, text } }`. The server queues exactly that message for the selected conversation of the authenticated shop. A response for this step includes `deliveryStatus`. An approval check without a body can retrieve the result or resume an approved send that has not started. Sent messages cannot be undone.

`GET /api/assistant/memories` returns `{ memories }` for the authenticated shop. `POST /api/assistant/memories` and `PATCH /api/assistant/memories/:id` accept `{ content }` and return `{ memory }` with status `201` and `200` respectively. `DELETE /api/assistant/memories/:id` returns `204`. A memory has `id`, `content`, `source`, `createdAt`, and `updatedAt`. Content is limited to 3–300 characters and each shop has at most 30 active memories. Duplicate, normalized content returns `409`. A missing or foreign memory returns `404`. Chat proposals use the existing approve and undo endpoints.

### Products
| Method | Path | Description |
|---|---|---|
| GET | `/api/products?q=&page=&limit=&includeInactive=1` | `{ items, page, limit, total }` của cửa hàng; `q` khớp tên hoặc mã hàng, `limit` mặc định 50 (tối đa 100), `total` để tính số trang; mặc định chỉ trả sản phẩm đang bán |
| GET | `/api/products/:id` | `{ item }` |
| POST | `/api/products` | `{ name, sku?, description?, price, cost?, stock?, variants?, image_url?, tags?, season?, category? }` → `201 { item }` |
| PATCH | `/api/products/:id` | cùng các trường của POST (tất cả tùy chọn) và `is_active` → `{ item }`; `is_active=true` bán lại sản phẩm đã ẩn |
| DELETE | `/api/products/:id` | ẩn sản phẩm (`is_active=false`) → `{ item }`; đơn và báo cáo cũ giữ nguyên |
| POST | `/api/products/import` | multipart `file` (.xlsx, tối đa 2 MB, 500 dòng) → `{ created, updated }` |
| GET | `/api/products/import-template` | tải tệp Excel mẫu (chỉ dòng tiêu đề) |

Tiền (`price`, `cost`) là số nguyên VND không âm; `stock` là số nguyên không âm. `season` nhận `xuan | ha | thu | dong | bon_mua` (hoặc `null`), `category` tự do tối đa 40 ký tự, `tags` tối đa 10 thẻ mỗi thẻ 40 ký tự. Sản phẩm của cửa hàng khác trả `404 PRODUCT_NOT_FOUND`, giống sản phẩm không tồn tại.

Tệp nhập có dòng đầu là tiêu đề, nhận các cột `Tên sản phẩm` (bắt buộc), `Mã hàng`, `Mô tả`, `Giá bán` (bắt buộc), `Giá vốn`, `Tồn kho`, `Danh mục`, `Mùa`, `Thẻ` (không phân biệt dấu/hoa thường; nhiều thẻ cách nhau bằng `,` `;` hoặc `|`). Dòng có `Mã hàng` trùng sản phẩm trong cùng cửa hàng thì cập nhật (ô trống xoá giá trị cũ), còn lại thì tạo mới. Một dòng sai làm cả tệp bị từ chối (`400 INVALID_FILE` với `details`) và không ghi gì; công thức và đối tượng nhúng trong XLSX bị từ chối.

### Orders
| Method | Path | Description |
|---|---|---|
| GET | `/api/orders?status=&from=&to=` | `{ items: Order[] }`, lọc theo cửa hàng, tối đa 100 đơn mới nhất; `from` gồm, `to` không gồm |
| GET | `/api/orders/:id` | `{ order: OrderDetail }` gồm hàng và giao dịch đã gắn với đơn của cửa hàng |
| PATCH | `/api/orders/:id/status` | `{ status: "SHIPPING" \| "COMPLETED" \| "CANCELLED" }` → `{ order: Order }`; chỉ PAID → SHIPPING, SHIPPING → COMPLETED, AWAITING_PAYMENT → CANCELLED; không chuyển sang PAID |

### Shop settings
| Method | Path | Description |
|---|---|---|
| GET | `/api/shop` | `{ shop: { name, bankCode, bankAccountNumber, bankAccountName, dispatchProvince } }` |
| PUT | `/api/shop` | Any of those fields, plus `password` when the bank account changes. `dispatchProvince` accepts a current province name (or another way to write it) and stores the canonical name; `null` clears it |
| GET | `/api/shop/provinces` | `{ provinces: string[] }`, the 34 current provinces and cities |

### Messenger
| Method | Path | Description |
|---|---|---|
| GET | `/api/shop/messenger` | Connection metadata for the authenticated shop. |
| PUT | `/api/shop/messenger` | `{ pageId, accessToken, password }` verifies the owner and Page token, saves the encrypted token, and attempts the Page webhook subscription. |
| POST | `/api/shop/messenger/retry-webhook` | Retries subscribing the shop's saved, verified Page and confirms both webhook fields. |
| POST | `/api/shop/messenger/disconnect` | `{ password }` removes the saved Page and token, then attempts to remove the Meta app's subscription. |
| GET | `/api/shop/messenger/reply-mode` | Returns `{ replyMode: { autoSend, autoSendPayment, serverEnabled, canConfigure } }` for the active shop. |
| GET | `/api/messenger/conversations/:id/order-requests` | `{ items: OrderRequest[] }`: requests waiting, approved or rejected in one conversation. |
| POST | `/api/messenger/order-requests/:id/approve` | Rechecks price, stock, setup and the 24-hour window, creates the order and sends the payment messages → `{ request, deliveries }`. Repeating it returns the same order. |
| POST | `/api/messenger/order-requests/:id/reject` | Rejects a pending request; nothing is sent to the customer → `{ request }`. |
| PUT | `/api/shop/messenger/reply-mode` | `{ autoSend, autoSendPayment, autoOrder?, password? }` updates the shop's preferences (turning `autoOrder` on also needs the password, a bank account, a dispatch province and SePay; leaving it out keeps it). The response and the GET also carry `autoOrder`, `orderingServerEnabled` and `orderingMissing`. Enabling either setting requires the owner password. Enabling payment auto-send requires an already enabled auto-send setting. |
| GET | `/api/messenger/conversations` | Up to 20 recent conversations with `id`, `customerName`, `aiPaused`, `lastMessage`, `updatedAt` and `pendingDrafts`. |
| GET | `/api/messenger/conversations/:id/messages` | The newest transcript items and drafts, ordered chronologically → `{ items, hasMore }`. `?limit=` sets how many (20 to 1000, default 20). Pending drafts are included first when selecting the items. |
| POST | `/api/messenger/conversations/:id/messages` | `{ content, requestId }` sends an owner-written message. Keep the same UUID across retries for the same submission. Returns `{ draft }`. |
| DELETE | `/api/messenger/conversations/:id` | Owner only. Removes the conversation, its messages, drafts, order requests, cart and care follow-ups → 204. Orders, customers and the ledger stay; Facebook keeps its copy. `409` while a message is being sent. |
| POST | `/api/messenger/conversations/:id/care/seen` | Owner only. Marks the conversation's care reports as read → 204. |
| PATCH | `/api/messenger/conversations/:id` | `{ careEnabled: true }` (owner only) turns care after a completed order on. Conversations list `careEnabled` and `careReports` (unread); the messages response carries `care: { orderCode, status, outcome, summary, replyText, reason, unseen } \| null`.<br>`{ aiPaused: true }` pauses the bot for this conversation |
| POST | `/api/messenger/drafts/:id/approve` | Optional `{ content }` to edit the text before approving. Returns `{ draft }`. Text still holding the old-price mask returns `400 PRICE_PLACEHOLDER_LEFT` (also for an owner-written message). |
| POST | `/api/messenger/drafts/:id/reject` | Dismisses a pending draft. Returns `{ draft }`. |
| POST | `/api/messenger/drafts/:id/retry` | An explicit retry of a `FAILED` attempt. Each failed attempt can create one successor. Returns `{ draft }`. |

Draft actions are scoped to the authenticated shop. A missing or foreign draft returns `404`. Edited text must contain 1–2,000 characters after trimming. The recipient comes from the draft's conversation. The response includes `id`, `conversationId`, `content`, `source`, `status`, `approvedBy`, `approvedAt`, `metaMessageId`, `failureReason`, `failureMessage`, `sentAt`, `createdAt`, and `updatedAt`.

Connection endpoints return `{ messenger: { connected, hasToken, saved, tokenStatus, webhookStatus, webhookWarning, tokenMask, pageIdMask, lastMessageAt, canConfigure, encryptionConfigured } }` without credentials. `saved` indicates a stored Page and token. `tokenStatus` is `none`, `unverified`, `valid`, or `invalid`. `webhookStatus` is `none`, `unverified`, `registered`, or `failed`. `registered` means Meta confirmed the required fields. A subscription failure keeps the saved connection and returns `webhookWarning`. Duplicate Page IDs return `409`, and saving requires `APP_ENCRYPTION_KEY`. `lastMessageAt` reflects the most recent incoming event of the saved Page.

Transcript items provide `id`, `role`, `content`, `createdAt`, `source`, `status`, `failureReason`, `failureMessage`, and `canRetry`. The dashboard uses these APIs unless `VITE_MOCK_API` includes `conversations`. A demo shop can view its sample transcript.

Approval commits before the server claims the send. Concurrent requests can return `SENDING`. Repeating approval for a delivered, rejected or failed draft returns its persisted state. `SENT` requires a Meta message ID and records the delivered text in the transcript. An explicit Meta rejection is `FAILED`. An ambiguous response or a send stuck for more than two minutes appears as `UNKNOWN`. These sends are never replayed automatically. A draft becomes `EXPIRED` when the most recent verified inbound for its Page is at least 24 hours old or unavailable. Legacy records without a verified Page and simulated messages cannot extend the window.

### Payments
| Method | Path | Description |
|---|---|---|
| GET | `/api/payments?match_status=` | SePay transactions; filter `UNDERPAID` / `NO_ORDER` for manual handling |
| POST | `/api/payments/:id/assign` | `{ orderId }`: manually assign a transaction to an order |

### Finance
| Method | Path | Description |
|---|---|---|
| GET | `/api/finance/summary?from=&to=` | `{ revenue, cost, grossProfit, expenses, netProfit, orderCount, aov }` |
| GET | `/api/finance/report?from=&to=` | Báo cáo từng phần, số khoản thiếu phân loại/giá vốn, dòng tiền, chuỗi ngày và sản phẩm; `netProfit` là `null` khi chưa đủ căn cứ. |
| GET | `/api/finance/timeseries?from=&to=&interval=day` | revenue by day/week |
| GET | `/api/finance/top-products?from=&to=&limit=5` | best-selling products |
| GET | `/api/finance/ledger` | income/expense ledger |
| GET | `/api/finance/ledger-book?code=...&from=...&to=...` | real ledger rows and server-computed section totals for the requested book and period; missing fields remain empty |
| GET | `/api/finance/ledger-threshold` | classified business revenue year-to-date and reference threshold |
| POST | `/api/finance/ledger` | create a manual `INCOME` or `EXPENSE` entry with `{ type, kind, channel, category, amount, documentRef, documentDate, industry, note, occurredAt }` → `201 { entry, message }` |
| DELETE | `/api/finance/ledger/:id` | delete a manual entry → `{ message }`; automatic entry → `409 ENTRY_NOT_MANUAL` |
| POST | `/api/finance/ask` | `{ question }` → `{ answer, data }` (AI finance assistant) |

The implemented finance types are defined in `client/src/lib/finance/types.ts`. `GET /ledger` returns `{ items, totals: { income, expense, net }, updatedAt }`; `from` is inclusive, `to` exclusive and dates include a timezone. Legacy entries can have `kind` or `channel` set to `null` when unknown. `GET /summary`, `/timeseries` and `/top-products` return `409 FINANCE_INCOMPLETE` if the period has no ledger data or contains unclassified entries; summary also requires known order costs. These cases are not represented as zero. Other finance endpoints remain proposals.

## References
- Messenger Webhooks: https://developers.facebook.com/docs/messenger-platform/webhooks
- Messenger Quick Start (Send API, page access token): https://developers.facebook.com/documentation/business-messaging/messenger-platform/getting-started/quick-start
- SePay Webhook: https://developer.sepay.vn/en/sepay-webhooks/tich-hop-webhook

### Cảnh báo trợ lý

`GET /api/alerts?status=OPEN|HELD|DISMISSED` trả `{ items: Alert[] }`. `GET /api/alerts/:id` trả `{ alert, receipt }`; `receipt` chỉ có ở cảnh báo ảnh chuyển khoản: `{ conversationId, imageUrl, receivedAt, reading: { amount, receiverAccount, note, time } | null }` (`reading` là nội dung AI đọc từ ảnh, có thể sai). `POST /api/alerts/:id/hold` và `/dismiss` trả `{ alert }`; chỉ đổi trạng thái cảnh báo, trả 404 nếu khác cửa hàng và 409 nếu đã xử lý. `POST /api/assistant/alerts/:id/safe-action` chuyển cảnh báo sang HELD. `POST /api/assistant/notices/:id/dismiss` chỉ tắt thông báo trong chat; không đổi trạng thái cảnh báo hoặc đơn.
