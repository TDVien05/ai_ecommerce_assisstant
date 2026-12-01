// All queries for the `order_requests` table.
import { query } from '../../config/database.js'
import { requireShopId } from '../guard.js'

const columns = `id, shop_id, conversation_id, customer_id, page_id, quote_mid, quote_message, confirm_mid, items,
  recipient_name, recipient_phone, recipient_address, province, subtotal, shipping_fee, total,
  shipping_zone, shipping_fee_version, status, order_id, automatic, decided_by, decided_at, created_at, updated_at`

export async function insertQuote(shopId, data, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `INSERT INTO order_requests (shop_id, conversation_id, customer_id, page_id, quote_mid, quote_message, items,
       recipient_name, recipient_phone, recipient_address, province, subtotal, shipping_fee, total,
       shipping_zone, shipping_fee_version)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13, $14, $15, $16)
     RETURNING ${columns}`,
    [shopId, data.conversationId, data.customerId, data.pageId, data.quoteMid, data.quoteMessage,
      JSON.stringify(data.items), data.recipientName, data.recipientPhone, data.recipientAddress, data.province,
      data.subtotal, data.shippingFee, data.total, data.shippingZone, data.shippingFeeVersion], db,
  )
  return rows[0]
}

/** A new quote replaces whatever was still open in the conversation. */
export async function supersedeOpen(shopId, conversationId, db) {
  requireShopId(shopId)
  await query(
    `UPDATE order_requests SET status = 'SUPERSEDED', updated_at = now()
      WHERE shop_id = $1 AND conversation_id = $2 AND status IN ('QUOTED', 'PENDING')`,
    [shopId, conversationId], db,
  )
}

export async function lockOpen(shopId, conversationId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT ${columns}, created_at > now() - interval '24 hours' AS fresh FROM order_requests
      WHERE shop_id = $1 AND conversation_id = $2 AND status IN ('QUOTED', 'PENDING') FOR UPDATE`,
    [shopId, conversationId], db,
  )
  return rows[0] ?? null
}

export async function findById(shopId, id, db) {
  requireShopId(shopId)
  const { rows } = await query(`SELECT ${columns} FROM order_requests WHERE shop_id = $1 AND id = $2`, [shopId, id], db)
  return rows[0] ?? null
}

export async function lockById(shopId, id, db) {
  requireShopId(shopId)
  const { rows } = await query(`SELECT ${columns} FROM order_requests WHERE shop_id = $1 AND id = $2 FOR UPDATE`, [shopId, id], db)
  return rows[0] ?? null
}

/** What the owner sees in one conversation: requests that reached them, with the order made from each. */
export async function listForConversation(shopId, conversationId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT r.*, o.payment_code, o.status AS order_status
       FROM order_requests r LEFT JOIN orders o ON o.id = r.order_id AND o.shop_id = r.shop_id
      WHERE r.shop_id = $1 AND r.conversation_id = $2 AND r.status IN ('PENDING', 'ORDERED', 'REJECTED')
      ORDER BY r.created_at DESC, r.id DESC LIMIT 20`,
    [shopId, conversationId], db,
  )
  return rows
}

export async function markPending(shopId, id, confirmMid, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE order_requests SET status = 'PENDING', confirm_mid = $3, updated_at = now()
      WHERE shop_id = $1 AND id = $2 AND status = 'QUOTED' RETURNING ${columns}`,
    [shopId, id, confirmMid], db,
  )
  return rows[0] ?? null
}

export async function markOrdered(shopId, id, { from, orderId, automatic, decidedBy = null, confirmMid = null }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE order_requests SET status = 'ORDERED', order_id = $4, automatic = $5, decided_by = $6,
            confirm_mid = COALESCE($7, confirm_mid), decided_at = now(), updated_at = now()
      WHERE shop_id = $1 AND id = $2 AND status = $3 RETURNING ${columns}`,
    [shopId, id, from, orderId, automatic, decidedBy, confirmMid], db,
  )
  return rows[0] ?? null
}

export async function markRejected(shopId, id, decidedBy, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE order_requests SET status = 'REJECTED', decided_by = $3, decided_at = now(), updated_at = now()
      WHERE shop_id = $1 AND id = $2 AND status = 'PENDING' RETURNING ${columns}`,
    [shopId, id, decidedBy], db,
  )
  return rows[0] ?? null
}

/** The unpaid, unexpired order the bot already made in this conversation, if any. */
export async function findAwaitingOrder(shopId, conversationId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT o.payment_code FROM order_requests r JOIN orders o ON o.id = r.order_id AND o.shop_id = r.shop_id
      WHERE r.shop_id = $1 AND r.conversation_id = $2 AND o.status = 'AWAITING_PAYMENT' AND o.expires_at > now()
      LIMIT 1`,
    [shopId, conversationId], db,
  )
  return rows[0] ?? null
}

export async function countDailyAutomatic(shopId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT count(*)::int AS total FROM order_requests WHERE shop_id = $1 AND automatic
       AND decided_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')`,
    [shopId], db,
  )
  return rows[0].total
}

/** The oldest request waiting for the owner, with how many are waiting. */
export async function pendingSummary(shopId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT id, (count(*) OVER ())::int AS total FROM order_requests
      WHERE shop_id = $1 AND status = 'PENDING' ORDER BY created_at, id LIMIT 1`,
    [shopId], db,
  )
  return rows[0] ?? null
}

/** The quote text of the conversation's open quote or request, or null. */
export async function openQuoteMessage(shopId, conversationId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT quote_message FROM order_requests WHERE shop_id = $1 AND conversation_id = $2 AND status IN ('QUOTED', 'PENDING')`,
    [shopId, conversationId], db,
  )
  return rows[0]?.quote_message ?? null
}

/** The request behind the unpaid, unexpired bot order of a conversation, with that order. */
export async function findAwaitingRequest(shopId, conversationId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT r.id, r.page_id, r.subtotal, r.shipping_fee, r.total, o.payment_code, o.expires_at
       FROM order_requests r JOIN orders o ON o.id = r.order_id AND o.shop_id = r.shop_id
      WHERE r.shop_id = $1 AND r.conversation_id = $2 AND o.status = 'AWAITING_PAYMENT' AND o.expires_at > now()
      ORDER BY o.created_at DESC LIMIT 1`,
    [shopId, conversationId], db,
  )
  return rows[0] ?? null
}

/** 'QUOTED', 'PENDING' or null: where the conversation's open quote stands. */
export async function findOpenStatus(shopId, conversationId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT status FROM order_requests WHERE shop_id = $1 AND conversation_id = $2
       AND status IN ('QUOTED', 'PENDING') AND created_at > now() - interval '24 hours'`,
    [shopId, conversationId], db,
  )
  return rows[0]?.status ?? null
}
