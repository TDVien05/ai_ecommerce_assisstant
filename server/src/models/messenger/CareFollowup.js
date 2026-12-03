// Table `care_followups`. Schema source: db/migrations/*.sql.
// One question to the customer per completed order, and what they answered.
import { createdAt, defineModel, opt, text, ts, updatedAt, uuid, uuidPk } from '../../lib/entityColumns.js'

export const CareFollowup = defineModel('CareFollowup', 'care_followups', {
  id: uuidPk(),
  shop_id: uuid(),
  conversation_id: uuid(),
  order_id: uuid(),
  status: text(),
  question: opt(text()),
  outcome: opt(text()),
  reply_text: opt(text()),
  summary: opt(text()),
  failure_reason: opt(text()),
  asked_at: opt(ts()),
  replied_at: opt(ts()),
  seen_at: opt(ts()),
  created_at: createdAt(),
  updated_at: updatedAt(),
})
