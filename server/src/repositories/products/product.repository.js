// All queries for the `products` table. See docs/ARCHITECTURE.md, section "Repositories".
import { query } from '../../config/database.js'
import { normalizeProductText } from '../../lib/productText.js'
import { requireShopId } from '../guard.js'

const columns = `id, shop_id, sku, name, description, price, cost, stock, variants, image_url, is_active, tags, season, category, created_at`

function listClause(shopId, { q, activeOnly = true } = {}) {
  requireShopId(shopId)
  const params = [shopId]
  let where = 'shop_id = $1'
  if (activeOnly) where += ' AND is_active'
  if (q) {
    params.push(`%${q}%`)
    where += ` AND (name ILIKE $${params.length} OR sku ILIKE $${params.length})`
  }
  return { where, params }
}

export async function list(shopId, { q, limit = 50, offset = 0, activeOnly = true } = {}, db) {
  const { where, params } = listClause(shopId, { q, activeOnly })
  params.push(limit, offset)
  const { rows } = await query(
    `SELECT ${columns} FROM products WHERE ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params, db,
  )
  return rows
}

/** Same filters as list(), for the page count. */
export async function countList(shopId, { q, activeOnly = true } = {}, db) {
  const { where, params } = listClause(shopId, { q, activeOnly })
  const { rows } = await query(`SELECT count(*)::int AS n FROM products WHERE ${where}`, params, db)
  return rows[0].n
}

export async function findById(shopId, id, db) {
  requireShopId(shopId)
  const { rows } = await query(`SELECT ${columns} FROM products WHERE shop_id = $1 AND id = $2`, [shopId, id], db)
  return rows[0] ?? null
}

/** SKU is not unique per shop; the newest row wins when older imports left duplicates. */
export async function findBySku(shopId, sku, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT ${columns} FROM products WHERE shop_id = $1 AND sku = $2 ORDER BY created_at DESC LIMIT 1`,
    [shopId, sku], db,
  )
  return rows[0] ?? null
}

export async function findByIds(shopId, ids, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT ${columns} FROM products WHERE shop_id = $1 AND id = ANY($2::uuid[])`,
    [shopId, ids], db,
  )
  return rows
}

/**
 * Advisory search for the customer bot. `q` matches the normalised name/sku/description/category
 * and tags, so accents and case do not matter. Every filter is optional and always shop-scoped.
 */
export async function search(shopId, { q, season, category, tags, maxPrice, inStockOnly = true, limit = 20, offset = 0 } = {}, db) {
  requireShopId(shopId)
  const params = [shopId]
  const where = ['shop_id = $1', 'is_active']
  if (q) {
    params.push(`%${normalizeProductText(q)}%`)
    const at = `$${params.length}`
    where.push(`(search_text LIKE ${at} OR EXISTS (SELECT 1 FROM unnest(tags) tag WHERE flowy_norm(tag) LIKE ${at}))`)
  }
  if (season) { params.push(season); where.push(`season = $${params.length}`) }
  if (category) { params.push(category); where.push(`flowy_norm(category) = flowy_norm($${params.length})`) }
  if (tags?.length) { params.push(tags.map(normalizeProductText)); where.push(`EXISTS (SELECT 1 FROM unnest(tags) tag WHERE flowy_norm(tag) = ANY($${params.length}::text[]))`) }
  if (Number.isInteger(maxPrice)) { params.push(maxPrice); where.push(`price <= $${params.length}`) }
  if (inStockOnly) where.push('stock > 0')
  params.push(limit, offset)
  const { rows } = await query(
    `SELECT ${columns} FROM products WHERE ${where.join(' AND ')}
      ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params, db,
  )
  return rows
}

export async function create(shopId, product, db) {
  requireShopId(shopId)
  const { sku = null, name, description = null, price, cost = 0, stock = 0, variants = {}, image_url = null, tags = [], season = null, category = null } = product
  const { rows } = await query(
    `INSERT INTO products (shop_id, sku, name, description, price, cost, stock, variants, image_url, tags, season, category)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING ${columns}`,
    [shopId, sku, name, description, price, cost, stock, variants, image_url, tags, season, category], db,
  )
  return rows[0]
}

export async function update(shopId, id, patch, db) {
  requireShopId(shopId)
  const allowed = ['sku', 'name', 'description', 'price', 'cost', 'stock', 'variants', 'image_url', 'is_active', 'tags', 'season', 'category']
  const entries = Object.entries(patch).filter(([key, value]) => allowed.includes(key) && value !== undefined)
  if (!entries.length) return findById(shopId, id, db)
  const sets = entries.map(([key], i) => `${key} = $${i + 3}`)
  const { rows } = await query(
    `UPDATE products SET ${sets.join(', ')} WHERE shop_id = $1 AND id = $2 RETURNING ${columns}`,
    [shopId, id, ...entries.map(([, value]) => value)], db,
  )
  return rows[0] ?? null
}

export async function deactivate(shopId, id, db) {
  return update(shopId, id, { is_active: false }, db)
}

/** Positive delta restocks, negative delta sells. Never goes below zero. */
export async function adjustStock(shopId, id, delta, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE products SET stock = stock + $3 WHERE shop_id = $1 AND id = $2 AND stock + $3 >= 0
     RETURNING ${columns}`,
    [shopId, id, delta], db,
  )
  return rows[0] ?? null
}

/** Demo copy: products of the template shop, in the caller's transaction. */
export async function copyFromShop(shopId, templateId, db) {
  await query(
    `INSERT INTO products (shop_id, sku, name, description, price, cost, stock, variants, image_url, is_active, tags, season, category)
     SELECT $1, sku, name, description, price, cost, stock, variants, image_url, is_active, tags, season, category
       FROM products WHERE shop_id = $2`,
    [shopId, templateId], db,
  )
}

/** Demo reset: delete every row of this shop, in the caller's transaction. */
export async function removeAllForShop(shopId, db) {
  requireShopId(shopId)
  await query('DELETE FROM products WHERE shop_id = $1', [shopId], db)
}
