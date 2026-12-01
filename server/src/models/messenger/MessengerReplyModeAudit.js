import { bool, createdAt, defineModel, opt, uuid, uuidPk } from '../../lib/entityColumns.js'

export const MessengerReplyModeAudit = defineModel('MessengerReplyModeAudit', 'messenger_reply_mode_audit', {
  id: uuidPk(),
  shop_id: uuid(),
  user_id: opt(uuid()),
  auto_send_before: bool(),
  auto_send_after: bool(),
  payment_before: bool(),
  payment_after: bool(),
  created_at: createdAt(),
  auto_order_before: bool(),
  auto_order_after: bool(),
})
