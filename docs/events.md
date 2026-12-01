# Webhook events

Every external event enters through one pipe: `services/webhook/webhook.service.js#ingest`.
Providers: `messenger`, `sepay`, `sim` (the in-app simulator).

## Intake contract

```
provider webhook → verify signature/API key → ingest({ provider, externalId, type, payload })
  1. store in webhook_events, UNIQUE (provider, external_id)
  2. duplicate → 200, nothing runs twice
  3. hard fraud rules (services/payments/fraud.service.js) → a fraud_checks row every time
  4. blocking fraud verdict → status IGNORED, handler never runs
  5. dispatch to every handler registered with onEvent(type, handler)
  6. status PROCESSED (or FAILED with the error message)
```

Messenger acknowledges a valid signed payload before asynchronous storage and processing.
SePay claims its event before replying. `webhook_events.status` is
`RECEIVED`, `PROCESSED`, `IGNORED`, or `FAILED`.

## `messenger.message`

Example with one messaging event. The controller splits batched events before intake.

```json
{
  "object": "page",
  "entry": [{
    "id": "<PAGE_ID>", "time": 1732700000000,
    "messaging": [{
      "sender": { "id": "<PSID>" },
      "recipient": { "id": "<PAGE_ID>" },
      "timestamp": 1732700000000,
      "message": { "mid": "m_ABC123", "text": "Áo này còn size M không?" }
    }]
  }]
}
```

- `externalId` = `message.mid`
- Shop resolved from `entry[0].id` → `shops.fb_page_id`
- Echoes (`message.is_echo`), `delivery`, `read`, `optin` are not forwarded
- The handler stores the customer's text and the event timestamp. For a valid Messenger event,
  the recipient Page must match the entry Page to verify the source used for the reply window.
- The bot checks the conversation pause flag and its quota, then records a pending outbox draft.
  The owner approves outbound delivery separately. Delivery and history imports use the Page
  access token stored for that shop. See [Messenger setup and delivery](MESSENGER.md).

## `messenger.postback`

```json
{
  "object": "page",
  "entry": [{
    "id": "<PAGE_ID>", "time": 1732700000000,
    "messaging": [{
      "sender": { "id": "<PSID>" },
      "recipient": { "id": "<PAGE_ID>" },
      "timestamp": 1732700000000,
      "postback": { "title": "Xem đơn", "payload": "VIEW_ORDER" }
    }]
  }]
}
```

- `externalId` = `<PSID>:<timestamp>` (Meta sends no `mid` for postbacks)
- A signed Messenger postback with a matching Page can be recorded as an inbound interaction.
  Simulated Messenger events can populate transcript data without qualifying for the reply window.

## `payment.received`

SePay shape (also what `/api/dev/simulate-payment` and `/webhooks/sim` produce):

```json
{
  "id": 92704,
  "gateway": "MB",
  "transactionDate": "2026-11-27 15:20:00",
  "accountNumber": "1017588888",
  "code": "DH8F3K2A",
  "content": "DH8F3K2A chuyen tien",
  "transferType": "in",
  "transferAmount": 250000,
  "referenceCode": "FT24012345678",
  "description": ""
}
```

- `externalId` = `id` (fallback `referenceCode`)
- Without a payment code, the shop is resolved from `subAccount` (virtual account), then `accountNumber` → `shops.bank_account_number`
- If `code` is empty, `DH…` is extracted from `content`

## Hard fraud rules (`fraud_checks`)

| Rule | Level | Effect |
|---|---|---|
| `invalid_signature` / bad API key | HIGH | 403, handler never runs, metadata only |
| `blocked_sender` | HIGH | PSID is in the shop's `blocklist` |
| `wrong_receiving_account` | HIGH | neither `accountNumber` nor `subAccount` equals the shop's `bank_account_number` |
| `outgoing_transfer` | HIGH | `transferType = "out"` |
| `reused_payment_code` | HIGH | that payment code was already reconciled |
| `passed` | LOW | nothing triggered (one row per event, for the audit trail) |

## Endpoints

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /webhooks/messenger` | `hub.verify_token` (FB_VERIFY_TOKEN) | Returns the challenge when verification succeeds |
| `POST /webhooks/messenger` | `X-Hub-Signature-256` (FB_APP_SECRET) | Verifies the raw body before parsing JSON |
| `POST /webhooks/sepay/:shopId` | `X-SePay-Signature` (HMAC-SHA256, secret của shop đó) | Mô hình nhiều shop — dùng đường này |
| `POST /webhooks/sepay` | `X-SePay-Signature` (secret toàn cục) hoặc API key | Chỉ cho cài đặt một shop (legacy) |
| `POST /webhooks/sim` | `X-Sim-Signature: sha256=<hex>` (SIM_WEBHOOK_SECRET) | same handlers as the real ones |
| `POST /api/dev/simulate-payment` | shop JWT | `{ orderId }` → builds a SePay payload |

## Registering a handler

```js
// e.g. from services/payments/payment.service.js
import { onEvent } from '../webhook/webhook.service.js'

const off = onEvent('payment.received', async ({ eventId, shopId, payload }) => {
  // reconcile the payment (payment.service, M4)
})
```

The returned function unregisters the handler. All handlers of one event run with
`Promise.allSettled`: if any fails the event is marked `FAILED`, but the others still ran.
