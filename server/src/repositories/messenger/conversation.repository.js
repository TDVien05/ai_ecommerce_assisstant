// All queries for the `conversations` table. See docs/ARCHITECTURE.md, section "Repositories".
import { query } from '../../config/database.js'
import { requireShopId } from '../guard.js'

const columns = 'id, shop_id, customer_id, ai_paused, care_enabled, created_at'
const currentProfile = 'NOT s.is_demo AND s.fb_page_id = u.messenger_profile_page_id'
const customerName = `COALESCE(NULLIF(BTRIM(u.name), ''), (
  SELECT NULLIF(BTRIM(o.shipping_name), '') FROM orders o
   WHERE o.shop_id = c.shop_id AND o.customer_id = u.id AND NULLIF(BTRIM(o.shipping_name), '') IS NOT NULL
   ORDER BY o.created_at DESC, o.id DESC LIMIT 1
), CASE WHEN ${currentProfile} THEN u.messenger_profile_name END, 'Khách hàng')`
const profilePicture = `CASE WHEN ${currentProfile} THEN u.messenger_profile_picture END`
const pictureVersion = `CASE WHEN ${currentProfile} AND u.messenger_profile_picture IS NOT NULL THEN u.messenger_profile_fetched_at END`

export async function list(shopId, { limit = 50, offset = 0 } = {}, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT ${columns} FROM conversations WHERE shop_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
    [shopId, limit, offset], db,
  )
  return rows
}

export async function listInbox(shopId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT c.id, c.ai_paused, c.care_enabled, ${customerName} AS customer_name,
            (SELECT count(*)::int FROM care_followups f
              WHERE f.shop_id = c.shop_id AND f.conversation_id = c.id AND f.seen_at IS NULL
                AND f.status IN ('WAITING', 'REPLIED', 'FAILED')) AS care_reports,
            ${profilePicture} AS avatar_url, ${pictureVersion} AS avatar_version,
            NOT s.is_demo AND s.fb_page_id IS NOT NULL AND s.fb_page_token IS NOT NULL
              AND u.psid ~ '^[0-9]{1,32}$'
              AND (u.messenger_profile_page_id IS DISTINCT FROM s.fb_page_id
                OR u.messenger_profile_attempted_at IS NULL
                OR u.messenger_profile_attempted_at <= now() - interval '24 hours')
              AND EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id
                AND m.role = 'user' AND m.messenger_page_id = s.fb_page_id) AS profile_due,
            recent.content AS last_message, COALESCE(recent.created_at, c.created_at) AS updated_at,
            (SELECT m.id FROM messages m WHERE m.conversation_id = c.id AND m.role = 'user'
              ORDER BY m.created_at DESC, m.id DESC LIMIT 1) AS last_inbound_id,
            (SELECT count(*)::int FROM messenger_outbox o
              WHERE o.shop_id = c.shop_id AND o.conversation_id = c.id AND o.status = 'DRAFT') AS pending_drafts,
            (SELECT count(*)::int FROM order_requests r
              WHERE r.shop_id = c.shop_id AND r.conversation_id = c.id AND r.status = 'PENDING') AS pending_orders
       FROM conversations c
       JOIN customers u ON u.id = c.customer_id AND u.shop_id = c.shop_id
       JOIN shops s ON s.id = c.shop_id
       LEFT JOIN LATERAL (
         SELECT m.content, m.created_at FROM messages m
          WHERE m.conversation_id = c.id AND m.role IN ('user', 'assistant')
          ORDER BY m.created_at DESC, m.id DESC LIMIT 1
       ) recent ON true
      WHERE c.shop_id = $1
      ORDER BY updated_at DESC, c.id DESC LIMIT 20`,
    [shopId], db,
  )
  return rows
}

export async function findById(shopId, id, db) {
  requireShopId(shopId)
  const { rows } = await query(`SELECT ${columns} FROM conversations WHERE shop_id = $1 AND id = $2`, [shopId, id], db)
  return rows[0] ?? null
}

export async function lockById(shopId, id, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT ${columns} FROM conversations WHERE shop_id = $1 AND id = $2 FOR UPDATE`,
    [shopId, id], db,
  )
  return rows[0] ?? null
}

export async function listRecipients(shopId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT c.id, ${customerName} AS name, ${profilePicture} AS "avatarUrl", ${pictureVersion} AS "avatarVersion"
       FROM conversations c JOIN customers u ON u.id = c.customer_id AND u.shop_id = c.shop_id
       JOIN shops s ON s.id = c.shop_id WHERE c.shop_id = $1
       ORDER BY c.created_at DESC LIMIT 100`,
    [shopId], db,
  )
  return rows
}

export async function findByCustomer(shopId, customerId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT ${columns} FROM conversations WHERE shop_id = $1 AND customer_id = $2`,
    [shopId, customerId], db,
  )
  return rows[0] ?? null
}

/** One conversation per customer; returns the existing row when it already exists. */
export async function ensureForCustomer(shopId, customerId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `INSERT INTO conversations (shop_id, customer_id) VALUES ($1, $2)
     ON CONFLICT (customer_id) DO UPDATE SET customer_id = EXCLUDED.customer_id
     RETURNING ${columns}`,
    [shopId, customerId], db,
  )
  return rows[0]
}

export async function setAiPaused(shopId, id, aiPaused, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE conversations SET ai_paused = $3 WHERE shop_id = $1 AND id = $2 RETURNING ${columns}`,
    [shopId, id, aiPaused], db,
  )
  return rows[0] ?? null
}

export async function setCareEnabled(shopId, id, enabled, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE conversations SET care_enabled = $3 WHERE shop_id = $1 AND id = $2 RETURNING ${columns}`,
    [shopId, id, enabled], db,
  )
  return rows[0] ?? null
}

/** Messages, drafts, order requests, carts and care follow-ups go with it (ON DELETE CASCADE). */
export async function remove(shopId, id, db) {
  requireShopId(shopId)
  await query('DELETE FROM conversations WHERE shop_id = $1 AND id = $2', [shopId, id], db)
}

/** Demo copy: conversations, matched to the copied customers by psid. Run after customers. */
export async function copyFromShop(shopId, templateId, db) {
  await query(
    `INSERT INTO conversations (shop_id, customer_id, ai_paused)
     SELECT $1, nc.id, oc.ai_paused
       FROM conversations oc
       JOIN customers tc ON tc.id = oc.customer_id
       JOIN customers nc ON nc.shop_id = $1 AND nc.psid = tc.psid
      WHERE oc.shop_id = $2`,
    [shopId, templateId], db,
  )
}

/** Demo reset: delete every row of this shop, in the caller's transaction. */
export async function removeAllForShop(shopId, db) {
  requireShopId(shopId)
  await query('DELETE FROM conversations WHERE shop_id = $1', [shopId], db)
}
