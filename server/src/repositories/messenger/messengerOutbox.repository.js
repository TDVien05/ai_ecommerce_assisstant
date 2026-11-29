import { query } from '../../config/database.js'
import { requireShopId } from '../guard.js'

export async function findByDedupeKey(shopId, key, db) {
  requireShopId(shopId)
  const { rows } = await query(
    'SELECT * FROM messenger_outbox WHERE shop_id = $1 AND dedupe_key = $2',
    [shopId, key], db,
  )
  return rows[0] ?? null
}

export async function lockById(shopId, id, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT o.*, o.updated_at < now() - interval '2 minutes' AS send_stale, u.psid
       FROM messenger_outbox o
       JOIN conversations c ON c.shop_id = o.shop_id AND c.id = o.conversation_id
       JOIN customers u ON u.shop_id = c.shop_id AND u.id = c.customer_id
      WHERE o.shop_id = $1 AND o.id = $2
      FOR UPDATE OF o`,
    [shopId, id], db,
  )
  return rows[0] ?? null
}

export async function createBotDraft(shopId, { conversationId, pageId, content, dedupeKey }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `INSERT INTO messenger_outbox (shop_id, conversation_id, page_id, content, source, dedupe_key)
     VALUES ($1, $2, $3, $4, 'bot', $5) RETURNING *`,
    [shopId, conversationId, pageId, content, dedupeKey], db,
  )
  return rows[0]
}

export async function supersedeDraft(shopId, conversationId, db) {
  requireShopId(shopId)
  await query(
    `UPDATE messenger_outbox SET status = 'REJECTED', updated_at = now(), failure_reason = 'SUPERSEDED'
      WHERE shop_id = $1 AND conversation_id = $2 AND status = 'DRAFT'`,
    [shopId, conversationId], db,
  )
}

export async function approve(shopId, id, { ownerId, content }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE messenger_outbox SET status = 'APPROVED', content = COALESCE($4, content),
            approved_by = $3, approved_at = now(), updated_at = now()
      WHERE shop_id = $1 AND id = $2 AND status = 'DRAFT'
        AND EXISTS (SELECT 1 FROM users WHERE id = $3 AND shop_id = $1)
      RETURNING *`,
    [shopId, id, ownerId, content ?? null], db,
  )
  return rows[0] ?? null
}

export async function transition(shopId, id, { from, to, failureReason = null, metaId = null }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE messenger_outbox SET status = $4, updated_at = now(), failure_reason = $5,
            meta_message_id = $6, sent_at = CASE WHEN $4 = 'SENT' THEN now() END
      WHERE shop_id = $1 AND id = $2 AND status = $3 RETURNING *`,
    [shopId, id, from, to, failureReason, metaId], db,
  )
  return rows[0] ?? null
}
