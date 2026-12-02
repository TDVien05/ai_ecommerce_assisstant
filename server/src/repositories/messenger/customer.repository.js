// All queries for the `customers` table. See docs/ARCHITECTURE.md, section "Repositories".
import { query } from '../../config/database.js'
import { requireShopId } from '../guard.js'

const columns = 'id, shop_id, psid, name, phone, address, created_at'

export async function mentionsKnownName(shopId, phrase, client) {
  requireShopId(shopId)
  const { rows } = await query(String.raw`SELECT EXISTS (
    SELECT 1 FROM customers
    CROSS JOIN LATERAL (SELECT trim(regexp_replace(translate(
      regexp_replace(normalize(lower(name), NFD), U&'[\0300-\036f]', '', 'g'), 'đ', 'd'),
      '[^[:alnum:]]+', ' ', 'g')) AS customer_name) AS normalized
    WHERE shop_id = $1 AND position(' ' in customer_name) > 0
      AND strpos(' ' || $2 || ' ', ' ' || customer_name || ' ') > 0
  ) AS found`, [shopId, phrase], client)
  return rows[0].found
}

export async function list(shopId, { limit = 50, offset = 0 } = {}, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT ${columns} FROM customers WHERE shop_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
    [shopId, limit, offset], db,
  )
  return rows
}

export async function findById(shopId, id, db) {
  requireShopId(shopId)
  const { rows } = await query(`SELECT ${columns} FROM customers WHERE shop_id = $1 AND id = $2`, [shopId, id], db)
  return rows[0] ?? null
}

export async function findByPsid(shopId, psid, db) {
  requireShopId(shopId)
  const { rows } = await query(`SELECT ${columns} FROM customers WHERE shop_id = $1 AND psid = $2`, [shopId, psid], db)
  return rows[0] ?? null
}

export async function create(shopId, { psid, name = null, phone = null, address = null }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `INSERT INTO customers (shop_id, psid, name, phone, address) VALUES ($1, $2, $3, $4, $5)
     RETURNING ${columns}`,
    [shopId, psid, name, phone, address], db,
  )
  return rows[0]
}

/** Insert or update the profile fields of a known customer (idempotent for webhook retries). */
export async function upsertByPsid(shopId, { psid, name = null, phone = null, address = null }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `INSERT INTO customers (shop_id, psid, name, phone, address) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (shop_id, psid) DO UPDATE
       SET name = COALESCE(EXCLUDED.name, customers.name),
           phone = COALESCE(EXCLUDED.phone, customers.phone),
           address = COALESCE(EXCLUDED.address, customers.address)
     RETURNING ${columns}`,
    [shopId, psid, name, phone, address], db,
  )
  return rows[0]
}

export async function update(shopId, id, patch, db) {
  requireShopId(shopId)
  const allowed = ['name', 'phone', 'address']
  const entries = Object.entries(patch).filter(([key, value]) => allowed.includes(key) && value !== undefined)
  if (!entries.length) return findById(shopId, id, db)
  const sets = entries.map(([key], i) => `${key} = $${i + 3}`)
  const { rows } = await query(
    `UPDATE customers SET ${sets.join(', ')} WHERE shop_id = $1 AND id = $2 RETURNING ${columns}`,
    [shopId, id, ...entries.map(([, value]) => value)], db,
  )
  return rows[0] ?? null
}

export async function claimMessengerProfile(shopId, { conversationId, pageId, encryptedToken, brokenVersion }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE customers u SET
       messenger_profile_name = CASE WHEN u.messenger_profile_page_id = $3 THEN u.messenger_profile_name END,
       messenger_profile_picture = CASE WHEN u.messenger_profile_page_id = $3 THEN u.messenger_profile_picture END,
       messenger_profile_fetched_at = CASE WHEN u.messenger_profile_page_id = $3 THEN u.messenger_profile_fetched_at END,
       messenger_profile_image_retry_at = CASE
         WHEN $5::timestamptz IS NOT NULL THEN now()
         WHEN u.messenger_profile_page_id = $3 THEN u.messenger_profile_image_retry_at END,
       messenger_profile_page_id = $3, messenger_profile_attempted_at = date_trunc('milliseconds', clock_timestamp())
     FROM conversations c JOIN shops s ON s.id = c.shop_id
     WHERE u.shop_id = $1 AND c.id = $2 AND c.shop_id = u.shop_id AND c.customer_id = u.id
       AND NOT s.is_demo AND s.fb_page_id = $3 AND s.fb_page_token = $4 AND u.psid ~ '^[0-9]{1,32}$'
       AND EXISTS (SELECT 1 FROM messages m WHERE m.conversation_id = c.id AND m.role = 'user' AND m.messenger_page_id = $3)
       AND (u.messenger_profile_page_id IS DISTINCT FROM $3 OR u.messenger_profile_attempted_at IS NULL
         OR u.messenger_profile_attempted_at <= now() - interval '24 hours'
         OR ($5::timestamptz IS NOT NULL AND u.messenger_profile_fetched_at = $5
           AND u.messenger_profile_attempted_at = $5
           AND (u.messenger_profile_image_retry_at IS NULL OR u.messenger_profile_image_retry_at <= now() - interval '24 hours')))
     RETURNING u.id, u.psid, u.messenger_profile_attempted_at AS attempted_at`,
    [shopId, conversationId, pageId, encryptedToken, brokenVersion ?? null], db,
  )
  return rows[0] ?? null
}

export async function storeMessengerProfile(shopId, { customerId, pageId, encryptedToken, attemptedAt, name, picture }, db) {
  requireShopId(shopId)
  const { rowCount } = await query(
    `UPDATE customers u SET messenger_profile_name = COALESCE($6, u.messenger_profile_name), messenger_profile_picture = $7,
       messenger_profile_fetched_at = $5
     FROM shops s WHERE u.shop_id = $1 AND u.id = $2 AND s.id = u.shop_id AND NOT s.is_demo
       AND s.fb_page_id = $3 AND s.fb_page_token = $4 AND u.messenger_profile_page_id = $3
       AND u.messenger_profile_attempted_at = $5`,
    [shopId, customerId, pageId, encryptedToken, attemptedAt, name, picture], db,
  )
  return rowCount === 1
}

export async function clearBrokenMessengerImage(shopId, conversationId, version, db) {
  requireShopId(shopId)
  const { rowCount } = await query(
    `UPDATE customers u SET messenger_profile_picture = NULL
     FROM conversations c JOIN shops s ON s.id = c.shop_id
     WHERE u.shop_id = $1 AND c.id = $2 AND c.shop_id = u.shop_id AND c.customer_id = u.id
       AND NOT s.is_demo AND s.fb_page_id = u.messenger_profile_page_id
       AND u.messenger_profile_fetched_at = $3 AND u.messenger_profile_picture IS NOT NULL`,
    [shopId, conversationId, version], db,
  )
  return rowCount === 1
}

/** Demo copy: customers of the template shop, in the caller's transaction. */
export async function copyFromShop(shopId, templateId, db) {
  await query(
    `INSERT INTO customers (shop_id, psid, name, phone, address)
     SELECT $1, psid, name, phone, address FROM customers WHERE shop_id = $2`,
    [shopId, templateId], db,
  )
}

/** Demo reset: delete every row of this shop, in the caller's transaction. */
export async function removeAllForShop(shopId, db) {
  requireShopId(shopId)
  await query('DELETE FROM customers WHERE shop_id = $1', [shopId], db)
}
