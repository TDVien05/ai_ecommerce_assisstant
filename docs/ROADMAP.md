# Roadmap

## M0 — Foundation
- [ ] Init monorepo `server/` + `client/`, ESLint/Prettier, `.gitignore`, `.env.example`
- [ ] PostgreSQL + migrations for the tables in [DATABASE.md](DATABASE.md)
- [ ] `errorHandler` middleware, logger, `GET /health` healthcheck

## M1 — Messenger echo bot
- [ ] `GET /webhooks/messenger` handshake
- [ ] `POST /webhooks/messenger` + verify `X-Hub-Signature-256` on the raw body
- [ ] Store customer/conversation/message, deduplicate by `mid`
- [ ] Echo the message back via the Send API → **Done when:** messaging the Page returns the same content

## M2 — AI product advice
- [ ] Product CRUD (API + dashboard page)
- [ ] `ai.service` + `search_products` tool
- [ ] Asynchronous processing after returning 200 to Meta
- [ ] Pass test cases 1–2 in [AI_AGENT.md](AI_AGENT.md)

## M3 — Order creation
Flow and rules: [tools.md](tools.md). Decided on 01/12/2026: the server creates an unpaid order when the customer agrees to its quote; only the payment webhook marks it paid.
- [ ] Stock per size and color
- [x] Mock shipping fee by region and item count (project-defined figures, not GHN prices; formula in [tools.md](tools.md), section 3.2) and the shop's dispatch province setting
- [x] Tools `quote_order`, `create_order`, automatic or owner-approved orders and the shop's switch
- [x] Order with `payment_code`, a 30-minute deadline, and the transfer details and VietQR image sent by the server
- [ ] On a matching payment, flag a stock shortage and notify the owner (ledger and stock already update in one transaction)
- [ ] Tool `cancel_order` (proposal only) for paid orders not yet shipping; manual refund: `PAID` → `CANCELLED` → `REFUNDED`
- [ ] Auto-send advice messages only after the server checks, the shop-wide off switch and their tests exist
- [ ] Pass test cases 3–4 and 8–12 in [AI_AGENT.md](AI_AGENT.md)

## M4 — Payments & anti-scam
- [ ] `POST /webhooks/sepay` following the checklist in [PAYMENT_ANTI_SCAM.md](PAYMENT_ANTI_SCAM.md)
- [ ] `check_payment_status` tool, confirmation message to the customer
- [ ] "Transactions needing attention" page (`UNDERPAID`, `NO_ORDER`)
- [ ] Pass test cases 5–6 using SePay Test mode

## M5 — Finance assistant
- [ ] Write `ledger_entries` when an order is PAID, expense entry form
- [ ] summary / timeseries / top-products APIs
- [ ] Dashboard: KPI cards, revenue chart, top products table
- [ ] `/api/finance/ask` + chat UI

## M6 — Operations
- [ ] Handover to a human (`ai_paused`), conversations page
- [ ] Shop owner auth (JWT)
- [x] Staff accounts created by the owner, without the ledger, reports, product cost, settings and central chat
- [x] Care after a completed order, turned on per conversation, with a report to the owner
- [x] The owner can delete a Messenger conversation
- [ ] Deploy (server + Postgres + HTTPS), prepare for Meta App Review
- [ ] Pass test case 7, error logging and monitoring
