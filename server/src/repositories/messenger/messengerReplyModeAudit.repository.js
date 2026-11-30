import { query } from '../../config/database.js'
import { requireShopId } from '../guard.js'

export async function recordReplyModeChange(shopId, userId, before, after, db) {
  requireShopId(shopId)
  const { rowCount } = await query(
    `INSERT INTO messenger_reply_mode_audit (shop_id, user_id, auto_send_before, auto_send_after, payment_before, payment_after)
     SELECT $1, id, $3, $4, $5, $6 FROM users WHERE shop_id = $1 AND id = $2`,
    [shopId, userId, before.autoSend, after.autoSend, before.autoSendPayment, after.autoSendPayment], db,
  )
  return rowCount === 1
}
