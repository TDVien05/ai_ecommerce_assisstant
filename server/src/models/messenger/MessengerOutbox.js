import { createdAt, defineModel, opt, text, ts, unique, updatedAt, uuid, uuidPk } from '../../lib/entityColumns.js'

export const MessengerOutbox = defineModel('MessengerOutbox', 'messenger_outbox', {
  id: uuidPk(),
  shop_id: uuid(),
  conversation_id: uuid(),
  page_id: text(),
  content: text(),
  source: text(),
  status: text(),
  dedupe_key: unique(text()),
  meta_message_id: unique(opt(text())),
  failure_reason: opt(text()),
  approved_by: opt(uuid()),
  approved_at: opt(ts()),
  sent_at: opt(ts()),
  created_at: createdAt(),
  updated_at: updatedAt(),
  image_url: opt(text()),
})
