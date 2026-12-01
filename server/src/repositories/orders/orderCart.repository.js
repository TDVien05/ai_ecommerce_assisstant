// All queries for the `order_carts` table.
import { query } from '../../config/database.js'
import { requireShopId } from '../guard.js'

const columns = `id, shop_id, conversation_id, items, recipient_name, recipient_phone, recipient_address,
  province, asked_province, updated_at`

/** The cart, unless it is older than the 24 hours Messenger lets the shop reply in. */
export async function findFresh(shopId, conversationId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT ${columns} FROM order_carts
      WHERE shop_id = $1 AND conversation_id = $2 AND updated_at > now() - interval '24 hours'`,
    [shopId, conversationId], db,
  )
  return rows[0] ?? null
}

export async function save(shopId, conversationId, cart, db) {
  requireShopId(shopId)
  await query(
    `INSERT INTO order_carts (shop_id, conversation_id, items, recipient_name, recipient_phone, recipient_address,
       province, asked_province)
     VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8)
     ON CONFLICT (conversation_id) DO UPDATE SET items = EXCLUDED.items, recipient_name = EXCLUDED.recipient_name,
       recipient_phone = EXCLUDED.recipient_phone, recipient_address = EXCLUDED.recipient_address,
       province = EXCLUDED.province, asked_province = EXCLUDED.asked_province, updated_at = now()
     WHERE order_carts.shop_id = EXCLUDED.shop_id`,
    [shopId, conversationId, JSON.stringify(cart.items), cart.recipientName, cart.recipientPhone,
      cart.recipientAddress, cart.province, cart.askedProvince], db,
  )
}

export async function remove(shopId, conversationId, db) {
  requireShopId(shopId)
  await query('DELETE FROM order_carts WHERE shop_id = $1 AND conversation_id = $2', [shopId, conversationId], db)
}
