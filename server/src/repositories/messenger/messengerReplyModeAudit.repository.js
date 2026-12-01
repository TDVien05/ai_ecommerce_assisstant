import { query } from '../../config/database.js'
import { requireShopId } from '../guard.js'

export async function recordReplyModeChange(shopId, userId, before, after, db) {
  requireShopId(shopId)
  const { rowCount } = await query(
    `INSERT INTO messenger_reply_mode_audit (shop_id, user_id, auto_send_before, auto_send_after, payment_before, payment_after,
       auto_order_before, auto_order_after)
     SELECT $1, id, $3, $4, $5, $6, $7, $8 FROM users WHERE shop_id = $1 AND id = $2`,
    [shopId, userId, before.autoSend, after.autoSend, before.autoSendPayment, after.autoSendPayment,
      before.autoOrder, after.autoOrder], db,
  )
  return rowCount === 1
}
