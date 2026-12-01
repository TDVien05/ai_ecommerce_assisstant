// All queries for the `assistant_sessions` table. See docs/ARCHITECTURE.md, section "Repositories".
import { query } from '../../config/database.js'
import { requireShopId } from '../guard.js'

const columns = 'id, title, created_at, updated_at'

export async function list(shopId, client) {
  requireShopId(shopId)
  const { rows } = await query(`SELECT ${columns} FROM assistant_sessions WHERE shop_id = $1 AND deleted_at IS NULL ORDER BY updated_at DESC, id`, [shopId], client)
  return rows
}

export async function create(shopId, session, client) {
  requireShopId(shopId)
  const { rows } = await query(`INSERT INTO assistant_sessions (shop_id, id, title) VALUES ($1, $2, $3) RETURNING ${columns}`, [shopId, session.id, session.title], client)
  return rows[0]
}

/** Marks activity and returns the row, or null when the session is unknown or deleted. */
export async function touch(shopId, id, client) {
  requireShopId(shopId)
  const { rows } = await query(`UPDATE assistant_sessions SET updated_at = now() WHERE shop_id = $1 AND id = $2 AND deleted_at IS NULL RETURNING ${columns}`, [shopId, id], client)
  return rows[0] ?? null
}

export async function exists(shopId, id, client) {
  requireShopId(shopId)
  return (await query('SELECT 1 FROM assistant_sessions WHERE shop_id = $1 AND id = $2 AND deleted_at IS NULL', [shopId, id], client)).rowCount > 0
}

/** Hides the session. Its messages and the logs of approved changes stay in the database. */
export async function softDelete(shopId, id, client) {
  requireShopId(shopId)
  return (await query('UPDATE assistant_sessions SET deleted_at = now() WHERE shop_id = $1 AND id = $2 AND deleted_at IS NULL', [shopId, id], client)).rowCount > 0
}
