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

export async function readSummary(shopId, id, client) {
  requireShopId(shopId)
  const { rows } = await query(`SELECT summary, summary_upto_seq, summary_depth,
    (summary_attempted_at IS NULL OR summary_attempted_at <= clock_timestamp() - interval '5 minutes') AS due
    FROM assistant_sessions WHERE shop_id = $1 AND id = $2 AND deleted_at IS NULL`, [shopId, id], client)
  return rows[0] ?? null
}

export async function claimSummary(shopId, id, previousSeq, client) {
  requireShopId(shopId)
  const { rows } = await query(`WITH claimable AS (
    SELECT shop_id, id FROM assistant_sessions WHERE shop_id = $1 AND id = $2
      AND deleted_at IS NULL AND summary_upto_seq = $3
      AND (summary_attempted_at IS NULL OR summary_attempted_at <= clock_timestamp() - interval '5 minutes')
    FOR UPDATE SKIP LOCKED
  ) UPDATE assistant_sessions AS session SET summary_attempted_at = clock_timestamp()
    FROM claimable WHERE session.shop_id = claimable.shop_id AND session.id = claimable.id
    RETURNING session.summary_attempted_at::text AS attempt`, [shopId, id, previousSeq], client)
  return rows[0]?.attempt ?? null
}

export async function saveSummary(shopId, id, { previousSeq, throughSeq, attempt, summary, depth }, client) {
  requireShopId(shopId)
  const { rowCount } = await query(`UPDATE assistant_sessions SET summary = $6, summary_upto_seq = $5,
      summary_updated_at = clock_timestamp(), summary_depth = $7
    WHERE shop_id = $1 AND id = $2 AND deleted_at IS NULL
      AND summary_upto_seq = $3 AND summary_attempted_at = $4::timestamptz AND $5 > $3`,
  [shopId, id, previousSeq, attempt, throughSeq, summary, depth], client)
  return rowCount === 1
}
