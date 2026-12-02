// All queries for the `shops` table. See docs/ARCHITECTURE.md, section "Repositories".
import { query } from '../../config/database.js'
import { requireShopId } from '../guard.js'

export async function findAssistantContext(shopId, now, client) {
  requireShopId(shopId)
  const { rows: [shop] } = await query(
    `SELECT name, (NOT is_demo AND fb_page_id IS NOT NULL AND fb_page_token IS NOT NULL
        AND fb_page_token_state IS DISTINCT FROM 'invalid'
        AND (fb_page_token_expires_at IS NULL OR fb_page_token_expires_at > $2)) AS messenger_connected
      FROM shops WHERE id = $1`,
    [shopId, now], client,
  )
  return shop ?? null
}

/** Public shop settings (never exposes the Page token). */
export async function findById(shopId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT id, name, fb_page_id, bank_code, bank_account_number, bank_account_name,
            is_demo, demo_expires_at, payment_provider, created_at
       FROM shops WHERE id = $1`,
    [shopId], db,
  )
  return rows[0] ?? null
}

/**
 * Shop row needed while reconciling a payment: the receiving account decides whether a
 * transfer belongs to this shop. Read-only, so no lock.
 */
export async function findForPayment(shopId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    'SELECT id, name, bank_code, bank_account_number, bank_account_name FROM shops WHERE id = $1',
    [shopId], db,
  )
  return rows[0] ?? null
}

/**
 * Encrypted webhook secret of one shop. Callers decrypt it with lib/secrets.js.
 * Never send this value to a client.
 */
export async function findWebhookSecret(shopId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    'SELECT sepay_webhook_secret FROM shops WHERE id = $1',
    [shopId], db,
  )
  return rows[0]?.sepay_webhook_secret ?? null
}

/** Store the already-encrypted secret. Pass null to remove it (shop stops accepting webhooks). */
export async function saveWebhookSecret(shopId, encrypted, provider = 'sepay', db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE shops SET sepay_webhook_secret = $2, payment_provider = $3
      WHERE id = $1
      RETURNING id, payment_provider, sepay_webhook_secret IS NOT NULL AS has_secret`,
    [shopId, encrypted, provider], db,
  )
  return rows[0] ?? null
}

/** Shops that have a webhook secret, for diagnostics (never returns the secret itself). */
export async function countWithWebhookSecret(db) {
  const { rows } = await query(
    'SELECT count(*)::int AS n FROM shops WHERE sepay_webhook_secret IS NOT NULL AND NOT is_demo',
    [], db,
  )
  return rows[0].n
}

const messengerConnectionColumns = `id, fb_page_id, fb_page_token, is_demo,
  fb_page_token_state, fb_page_token_expires_at, fb_page_webhook_state, fb_page_webhook_error`
const messengerReplyModeColumns = `id, is_demo, fb_page_id, messenger_auto_send, messenger_auto_send_payment,
  messenger_auto_order, bank_code, bank_account_number, dispatch_province, sepay_webhook_secret`

export async function findMessengerReplyMode(shopId, { lock = false } = {}, db) {
  requireShopId(shopId)
  const { rows } = await query(`SELECT ${messengerReplyModeColumns} FROM shops WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [shopId], db)
  return rows[0] ?? null
}

/** Everything ordering depends on, locked so limits and settings cannot change mid-order. Server only. */
export async function lockForOrdering(shopId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT ${messengerReplyModeColumns}, bank_account_name FROM shops WHERE id = $1 FOR UPDATE`, [shopId], db,
  )
  return rows[0] ?? null
}

export async function saveMessengerReplyMode(shopId, { autoSend, autoSendPayment, autoOrder }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE shops SET messenger_auto_send = $2, messenger_auto_send_payment = $3, messenger_auto_order = $4
      WHERE id = $1 AND NOT is_demo RETURNING ${messengerReplyModeColumns}`,
    [shopId, autoSend, autoSendPayment, autoOrder], db,
  )
  return rows[0] ?? null
}

/** Stored Messenger credentials. Keep this row on the server. */
export async function findByIdWithToken(shopId, db) {
  requireShopId(shopId)
  const { rows } = await query(`SELECT ${messengerConnectionColumns} FROM shops WHERE id = $1`, [shopId], db)
  return rows[0] ?? null
}

export async function tryMessengerPageLock(pageId, db) {
  const { rows } = await query(
    "SELECT pg_try_advisory_xact_lock(hashtextextended('messenger-page:' || $1::text, 0)) AS acquired",
    [pageId], db,
  )
  return rows[0].acquired
}

export async function saveMessengerConnection(shopId, { pageId, encryptedToken, tokenState = null, expiresAt = null, previous }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE shops SET fb_page_id = $2, fb_page_token = $3,
        fb_page_token_state = $7, fb_page_token_expires_at = $8,
        fb_page_webhook_state = NULL, fb_page_webhook_error = NULL
      WHERE id = $1 AND NOT is_demo AND fb_page_id IS DISTINCT FROM $4
        AND fb_page_id IS NOT DISTINCT FROM $5 AND fb_page_token IS NOT DISTINCT FROM $6
      RETURNING ${messengerConnectionColumns}`,
    [shopId, pageId, encryptedToken, TEMPLATE_PAGE_ID, previous.fb_page_id, previous.fb_page_token, tokenState, expiresAt], db,
  )
  return rows[0] ?? null
}

export async function saveMessengerWebhookState(shopId, { previous, state, message }, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE shops SET fb_page_webhook_state = $4, fb_page_webhook_error = $5
      WHERE id = $1 AND fb_page_id = $2 AND fb_page_token = $3 AND NOT is_demo
        AND fb_page_token_state IS DISTINCT FROM 'invalid'
      RETURNING ${messengerConnectionColumns}`,
    [shopId, previous.fb_page_id, previous.fb_page_token, state, message], db,
  )
  return rows[0] ?? null
}

export async function invalidateMessengerToken(shopId, { pageId, encryptedToken }, db) {
  requireShopId(shopId)
  await query(
    `UPDATE shops SET fb_page_token_state = 'invalid'
      WHERE id = $1 AND fb_page_id = $2 AND fb_page_token = $3 AND NOT is_demo`,
    [shopId, pageId, encryptedToken], db,
  )
}

/** On startup, upgrade plaintext legacy tokens without overwriting concurrent settings changes. */
export async function listLegacyPageTokens(db) {
  const { rows } = await query(
    "SELECT id, fb_page_token FROM shops WHERE fb_page_token IS NOT NULL AND fb_page_token !~ '^v[0-9]+:'",
    [], db,
  )
  return rows
}

export async function replaceLegacyPageToken(shopId, previous, encrypted, db) {
  requireShopId(shopId)
  await query(
    'UPDATE shops SET fb_page_token = $3 WHERE id = $1 AND fb_page_token = $2',
    [shopId, previous, encrypted], db,
  )
}

/** Messenger webhooks only carry the Page id; demo shops share the template's Page id. */
export async function findByPageId(fbPageId, db) {
  const { rows } = await query(
    `SELECT id, name, fb_page_id, bank_code, bank_account_number, bank_account_name,
            is_demo, demo_expires_at
       FROM shops WHERE fb_page_id = $1 AND NOT is_demo
      ORDER BY created_at LIMIT 1`,
    [fbPageId], db,
  )
  return rows[0] ?? null
}

/**
 * SePay webhooks only carry receiving numbers: the account, then the virtual account if one matched.
 * A shop saved under the later (more specific) number wins.
 */
export async function findByBankAccount(accountNumbers, db) {
  if (!accountNumbers.length) return null
  const { rows } = await query(
    `SELECT id, name, bank_code, bank_account_number, is_demo
       FROM shops WHERE bank_account_number = ANY($1::text[]) AND NOT is_demo
      ORDER BY array_position($1::text[], bank_account_number::text) DESC, created_at LIMIT 1`,
    [accountNumbers], db,
  )
  return rows[0] ?? null
}

export async function updateSettings(shopId, patch, db) {
  requireShopId(shopId)
  const allowed = ['name', 'bank_code', 'bank_account_number', 'bank_account_name']
  const entries = Object.entries(patch).filter(([key, value]) => allowed.includes(key) && value !== undefined)
  if (!entries.length) return findById(shopId, db)
  const sets = entries.map(([key], i) => `${key} = $${i + 2}`)
  const { rows } = await query(
    `UPDATE shops SET ${sets.join(', ')} WHERE id = $1
     RETURNING id, name, fb_page_id, bank_code, bank_account_number, bank_account_name, is_demo, demo_expires_at`,
    [shopId, ...entries.map(([, value]) => value)], db,
  )
  return rows[0] ?? null
}

/** Cross-shop maintenance query for the demo cleanup job (the only repo function without a shop id). */
export async function findExpiredDemoShops(now = new Date(), db) {
  const { rows } = await query(
    'SELECT id, name, demo_expires_at FROM shops WHERE is_demo AND demo_expires_at IS NOT NULL AND demo_expires_at < $1',
    [now], db,
  )
  return rows
}

export async function deleteById(shopId, db) {
  requireShopId(shopId)
  await query('DELETE FROM shops WHERE id = $1', [shopId], db)
}

const settingsColumns = 'id, name, bank_code, bank_account_number, bank_account_name, dispatch_province'

export async function findShop(id, { client, lock = false } = {}) {
  const { rows } = await query(`SELECT ${settingsColumns} FROM shops WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id], client)
  return rows[0] ?? null
}

export async function saveShop(id, settings, client) {
  const { rows } = await query(
    `UPDATE shops SET name = $2, bank_code = $3, bank_account_number = $4, bank_account_name = $5,
        dispatch_province = $6 WHERE id = $1 RETURNING ${settingsColumns}`,
    [id, settings.name, settings.bankCode, settings.bankAccountNumber, settings.bankAccountName, settings.dispatchProvince], client,
  )
  return rows[0] ?? null
}

/** fb_page_id of the seeded template shop that every demo shop copies. */
export const TEMPLATE_PAGE_ID = 'TEMPLATE_LAN_CLOSET'

export async function findTemplate(db) {
  const { rows } = await query(
    'SELECT id, name, bank_code, bank_account_number, bank_account_name FROM shops WHERE fb_page_id = $1',
    [TEMPLATE_PAGE_ID], db,
  )
  return rows[0] ?? null
}

/** New demo shop that expires after ttlHours. */
export async function createDemo({ name, bankCode, bankAccountNumber, bankAccountName, ttlHours }, db) {
  const { rows } = await query(
    `INSERT INTO shops (name, bank_code, bank_account_number, bank_account_name, is_demo, demo_expires_at)
     VALUES ($1, $2, $3, $4, true, now() + make_interval(hours => $5))
     RETURNING id, name, demo_expires_at`,
    [name, bankCode, bankAccountNumber, bankAccountName, ttlHours], db,
  )
  return rows[0]
}

export async function findDemoFlag(shopId, db) {
  const { rows } = await query('SELECT id, is_demo FROM shops WHERE id = $1', [shopId], db)
  return rows[0] ?? null
}

export async function extendDemo(shopId, ttlHours, db) {
  await query(
    'UPDATE shops SET demo_expires_at = now() + make_interval(hours => $2) WHERE id = $1',
    [shopId, ttlHours], db,
  )
}
