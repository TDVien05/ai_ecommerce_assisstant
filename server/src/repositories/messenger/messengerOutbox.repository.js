import { query } from '../../config/database.js'
import { requireShopId } from '../guard.js'

export async function pendingBotDrafts(shopId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT id, (count(*) OVER ())::int AS total FROM messenger_outbox
      WHERE shop_id = $1 AND status = 'DRAFT' AND source = 'bot'
      ORDER BY created_at, id LIMIT 1`,
    [shopId], db,
  )
  return rows[0] ?? null
}

export async function listTimeline(shopId, conversationId, { limit = 20 } = {}, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `WITH timeline AS (
       SELECT m.id, m.role, m.content, m.created_at, NULL::text AS source,
              CASE WHEN m.role = 'assistant' THEN CASE WHEN m.mid IS NOT NULL THEN 'SENT' ELSE 'UNKNOWN' END END AS status,
              NULL::text AS failure_reason, false AS can_retry, NULL::text AS image_url
        FROM messages m JOIN conversations c ON c.id = m.conversation_id
        WHERE c.shop_id = $1 AND c.id = $2 AND m.role IN ('user', 'assistant')
          AND NOT EXISTS (SELECT 1 FROM messenger_outbox o
            WHERE o.shop_id = $1 AND o.conversation_id = $2 AND o.meta_message_id = m.mid)
       UNION ALL
       SELECT o.id, 'assistant', o.content, COALESCE(o.sent_at, o.created_at), o.source,
              CASE WHEN o.status = 'SENDING' AND o.updated_at < now() - interval '2 minutes'
                   THEN 'UNKNOWN' ELSE o.status END,
              o.failure_reason, o.status = 'FAILED' AND NOT EXISTS (
                SELECT 1 FROM messenger_outbox r WHERE r.shop_id = o.shop_id
                  AND r.dedupe_key = 'retry:' || o.shop_id || ':' || o.id),
              o.image_url
        FROM messenger_outbox o WHERE o.shop_id = $1 AND o.conversation_id = $2
          AND o.failure_reason IS DISTINCT FROM 'SUPERSEDED'
     )
     SELECT * FROM (
       -- A customer row has no status: IS TRUE keeps it ranked by time instead of after every shop row.
       SELECT * FROM timeline ORDER BY (status = 'DRAFT') IS TRUE DESC, created_at DESC, id DESC LIMIT $3
     ) recent ORDER BY created_at, id`,
    [shopId, conversationId, limit], db,
  )
  return rows
}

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

export async function createBotDraft(shopId, { conversationId, pageId, content, dedupeKey, holdReason = null }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `INSERT INTO messenger_outbox (shop_id, conversation_id, page_id, content, source, dedupe_key, failure_reason)
     VALUES ($1, $2, $3, $4, 'bot', $5, $6) RETURNING *`,
    [shopId, conversationId, pageId, content, dedupeKey, holdReason], db,
  )
  return rows[0]
}

export async function countDailyAutoAttempts(shopId, conversationId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT count(*)::int AS shop_count,
            (count(*) FILTER (WHERE conversation_id = $2))::int AS conversation_count
       FROM messenger_outbox WHERE shop_id = $1 AND source = 'bot_auto'
         AND approved_at >= (date_trunc('day', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')`,
    [shopId, conversationId], db,
  )
  return rows[0]
}

export async function claimAutomaticDraft(shopId, id, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE messenger_outbox SET source = 'bot_auto', status = 'SENDING', approved_at = now(), updated_at = now()
      WHERE shop_id = $1 AND id = $2 AND source = 'bot' AND status = 'DRAFT' RETURNING *`,
    [shopId, id], db,
  )
  return rows[0] ?? null
}

export async function createApproved(shopId, { conversationId, pageId, content, dedupeKey, ownerId, source, imageUrl = null }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `INSERT INTO messenger_outbox
       (shop_id, conversation_id, page_id, content, source, dedupe_key, status, approved_by, approved_at, image_url)
     SELECT $1, $2, $3, $4, $7, $5, 'APPROVED', u.id, now(), $8
       FROM users u WHERE u.shop_id = $1 AND u.id = $6
     ON CONFLICT (dedupe_key) DO NOTHING RETURNING *`,
    [shopId, conversationId, pageId, content, dedupeKey, ownerId, source, imageUrl], db,
  )
  return rows[0] ?? null
}

/** A server-built order message, queued to send. `ownerId` is null for automatic orders. */
export async function createOrderMessage(shopId, { conversationId, pageId, content, dedupeKey, ownerId, imageUrl = null }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `INSERT INTO messenger_outbox
       (shop_id, conversation_id, page_id, content, source, dedupe_key, status, approved_by, approved_at, image_url, created_at)
     VALUES ($1, $2, $3, $4, 'order', $5, 'APPROVED', $6, now(), $7, clock_timestamp()) RETURNING *`,
    [shopId, conversationId, pageId, content, dedupeKey, ownerId, imageUrl], db,
  )
  return rows[0]
}

/** A server-written care message, queued to send. No user approved it: the owner turned care on. */
export async function createCareMessage(shopId, { conversationId, pageId, content, dedupeKey }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `INSERT INTO messenger_outbox
       (shop_id, conversation_id, page_id, content, source, dedupe_key, status, approved_at)
     VALUES ($1, $2, $3, $4, 'care', $5, 'APPROVED', now())
     ON CONFLICT (dedupe_key) DO NOTHING RETURNING *`,
    [shopId, conversationId, pageId, content, dedupeKey], db,
  )
  return rows[0] ?? null
}

/** A shop message of this conversation that has not reached the customer yet. */
export async function hasUnsentReply(shopId, conversationId, db) {
  requireShopId(shopId)
  const { rowCount } = await query(
    `SELECT 1 FROM messenger_outbox WHERE shop_id = $1 AND conversation_id = $2
        AND (status IN ('DRAFT', 'APPROVED') OR (status = 'SENDING' AND updated_at > now() - interval '2 minutes'))
      LIMIT 1`,
    [shopId, conversationId], db,
  )
  return rowCount > 0
}

/** A message being delivered right now; its result still has to be stored. */
export async function hasSendInFlight(shopId, conversationId, db) {
  requireShopId(shopId)
  const { rowCount } = await query(
    `SELECT 1 FROM messenger_outbox WHERE shop_id = $1 AND conversation_id = $2
        AND status = 'SENDING' AND updated_at > now() - interval '2 minutes' LIMIT 1`,
    [shopId, conversationId], db,
  )
  return rowCount > 0
}

/** Claim a server-built quote or question for sending. It does not count against the advice limits. */
export async function claimOrderDraft(shopId, id, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE messenger_outbox SET source = 'order', status = 'SENDING', approved_at = now(), updated_at = now()
      WHERE shop_id = $1 AND id = $2 AND source = 'bot' AND status = 'DRAFT' RETURNING *`,
    [shopId, id], db,
  )
  return rows[0] ?? null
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
