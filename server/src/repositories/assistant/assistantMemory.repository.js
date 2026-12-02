import { query } from '../../config/database.js'
import { requireShopId } from '../guard.js'

const fields = 'id, content, source, created_at, updated_at, deleted_at, updated_at::text AS revision'

export function lockShop(shopId, client) {
  requireShopId(shopId)
  return query("SELECT pg_advisory_xact_lock(hashtextextended('assistant_memories:' || $1::text, 0))", [shopId], client)
}

export async function list(shopId, client) {
  requireShopId(shopId)
  const { rows } = await query(`SELECT ${fields} FROM assistant_memories
    WHERE shop_id = $1 AND deleted_at IS NULL ORDER BY updated_at DESC, id LIMIT 30`, [shopId], client)
  return rows
}

export async function find(shopId, id, client) {
  requireShopId(shopId)
  const { rows } = await query(`SELECT ${fields} FROM assistant_memories WHERE shop_id = $1 AND id = $2`, [shopId, id], client)
  return rows[0] ?? null
}

export async function findPrefix(shopId, prefix, client) {
  requireShopId(shopId)
  const { rows } = await query(`SELECT ${fields} FROM assistant_memories
    WHERE shop_id = $1 AND deleted_at IS NULL AND left(id::text, 8) = $2 LIMIT 2`, [shopId, prefix], client)
  return rows
}

export async function count(shopId, client) {
  requireShopId(shopId)
  const { rows } = await query('SELECT count(*)::int AS count FROM assistant_memories WHERE shop_id = $1 AND deleted_at IS NULL', [shopId], client)
  return rows[0].count
}

export async function insert(shopId, { id, content, hash, source, userId }, client) {
  requireShopId(shopId)
  const { rows } = await query(`INSERT INTO assistant_memories (shop_id, id, content, content_hash, source, created_by)
    VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${fields}`, [shopId, id, content, hash, source, userId], client)
  return rows[0]
}

export async function update(shopId, id, { content, hash }, client) {
  requireShopId(shopId)
  const { rows } = await query(`UPDATE assistant_memories SET content = $3, content_hash = $4, updated_at = clock_timestamp()
    WHERE shop_id = $1 AND id = $2 AND deleted_at IS NULL RETURNING ${fields}`, [shopId, id, content, hash], client)
  return rows[0] ?? null
}

export async function setDeleted(shopId, id, deleted, client) {
  requireShopId(shopId)
  const { rows } = await query(`UPDATE assistant_memories SET
    deleted_at = CASE WHEN $3 THEN clock_timestamp() ELSE NULL END, updated_at = clock_timestamp()
    WHERE shop_id = $1 AND id = $2 RETURNING ${fields}`, [shopId, id, deleted], client)
  return rows[0] ?? null
}
