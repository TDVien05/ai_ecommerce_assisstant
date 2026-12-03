// All queries for the `care_followups` table. See docs/ARCHITECTURE.md, section "Repositories".
import { query } from '../../config/database.js'
import { requireShopId } from '../guard.js'

/** What the owner has not looked at yet: an answer, a question still waiting, or a failed send. */
const unseen = (f) => `${f}seen_at IS NULL AND ${f}status IN ('WAITING', 'REPLIED', 'FAILED')`

/** Queue a question for a completed order, only when its customer's conversation has care turned on. */
export async function scheduleForOrder(shopId, orderId, db) {
  requireShopId(shopId)
  await query(
    `INSERT INTO care_followups (shop_id, conversation_id, order_id)
     SELECT c.shop_id, c.id, o.id FROM orders o
       JOIN conversations c ON c.shop_id = o.shop_id AND c.customer_id = o.customer_id
      WHERE o.shop_id = $1 AND o.id = $2 AND c.care_enabled
     ON CONFLICT (shop_id, order_id) DO NOTHING`,
    [shopId, orderId], db,
  )
}

/** The completion was undone: forget a question that has not been sent. */
export async function removeUnsentForOrder(shopId, orderId, db) {
  requireShopId(shopId)
  await query(
    `DELETE FROM care_followups WHERE shop_id = $1 AND order_id = $2 AND status IN ('PENDING', 'WAITING')`,
    [shopId, orderId], db,
  )
}

export async function cancelUnsentForConversation(shopId, conversationId, db) {
  requireShopId(shopId)
  await query(
    `UPDATE care_followups SET status = 'CANCELLED', updated_at = now()
      WHERE shop_id = $1 AND conversation_id = $2 AND status IN ('PENDING', 'WAITING')`,
    [shopId, conversationId], db,
  )
}

/** Background sweep over every shop: questions still to be sent, least recently looked at first. */
export async function listAllUnsent(limit = 100, db) {
  const { rows } = await query(
    `SELECT id, shop_id, conversation_id FROM care_followups
      WHERE status IN ('PENDING', 'WAITING') ORDER BY updated_at, id LIMIT $1`,
    [limit], db,
  )
  return rows
}

export async function lockById(shopId, id, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT f.*, o.payment_code, o.status AS order_status,
            f.created_at < now() - interval '7 days' AS expired
       FROM care_followups f JOIN orders o ON o.id = f.order_id AND o.shop_id = f.shop_id
      WHERE f.shop_id = $1 AND f.id = $2 FOR UPDATE OF f`,
    [shopId, id], db,
  )
  return rows[0] ?? null
}

/** The sweep looked at this row: move it to the back of the queue. */
export async function touch(shopId, id, db) {
  requireShopId(shopId)
  await query('UPDATE care_followups SET updated_at = now() WHERE shop_id = $1 AND id = $2', [shopId, id], db)
}

export async function markWaiting(shopId, id, reason, db) {
  requireShopId(shopId)
  await query(
    `UPDATE care_followups SET status = 'WAITING', failure_reason = $3, seen_at = NULL, updated_at = now()
      WHERE shop_id = $1 AND id = $2 AND status IN ('PENDING', 'WAITING')`,
    [shopId, id, reason], db,
  )
}

export async function markCancelled(shopId, id, reason, db) {
  requireShopId(shopId)
  await query(
    `UPDATE care_followups SET status = 'CANCELLED', failure_reason = $3, updated_at = now()
      WHERE shop_id = $1 AND id = $2 AND status IN ('PENDING', 'WAITING')`,
    [shopId, id, reason], db,
  )
}

export async function markAsked(shopId, id, question, db) {
  requireShopId(shopId)
  await query(
    `UPDATE care_followups SET status = 'ASKED', question = $3, failure_reason = NULL,
            asked_at = now(), seen_at = NULL, updated_at = now()
      WHERE shop_id = $1 AND id = $2 AND status IN ('PENDING', 'WAITING')`,
    [shopId, id, question], db,
  )
}

export async function markFailed(shopId, id, reason, db) {
  requireShopId(shopId)
  await query(
    `UPDATE care_followups SET status = 'FAILED', failure_reason = $3, seen_at = NULL, updated_at = now()
      WHERE shop_id = $1 AND id = $2 AND status = 'ASKED'`,
    [shopId, id, reason], db,
  )
}

/** The question this conversation has not answered yet. */
export async function findAsked(shopId, conversationId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT * FROM care_followups WHERE shop_id = $1 AND conversation_id = $2 AND status = 'ASKED'
        AND asked_at > now() - interval '7 days' ORDER BY asked_at DESC LIMIT 1`,
    [shopId, conversationId], db,
  )
  return rows[0] ?? null
}

export async function markReplied(shopId, id, { outcome, replyText, summary }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE care_followups SET status = 'REPLIED', outcome = $3, reply_text = $4, summary = $5,
            replied_at = now(), seen_at = NULL, updated_at = now()
      WHERE shop_id = $1 AND id = $2 AND status = 'ASKED' RETURNING id`,
    [shopId, id, outcome, replyText, summary], db,
  )
  return Boolean(rows[0])
}

/** The follow-up the conversation view shows: an unseen problem first, otherwise the newest. */
export async function latestForConversation(shopId, conversationId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT f.*, o.payment_code, (${unseen('f.')}) AS unseen
       FROM care_followups f JOIN orders o ON o.id = f.order_id AND o.shop_id = f.shop_id
      WHERE f.shop_id = $1 AND f.conversation_id = $2 AND f.status <> 'CANCELLED'
      ORDER BY (f.seen_at IS NULL AND f.outcome IN ('ISSUE', 'UNCLEAR')) IS TRUE DESC, f.updated_at DESC, f.id
      LIMIT 1`,
    [shopId, conversationId], db,
  )
  return rows[0] ?? null
}

export async function markSeen(shopId, conversationId, db) {
  requireShopId(shopId)
  await query(
    `UPDATE care_followups SET seen_at = now() WHERE shop_id = $1 AND conversation_id = $2 AND ${unseen('')}`,
    [shopId, conversationId], db,
  )
}

export async function pendingReports(shopId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT id, (count(*) OVER ())::int AS total,
            (count(*) FILTER (WHERE outcome IN ('ISSUE', 'UNCLEAR')) OVER ())::int AS attention
       FROM care_followups WHERE shop_id = $1 AND ${unseen('')}
      ORDER BY created_at, id LIMIT 1`,
    [shopId], db,
  )
  return rows[0] ?? null
}
