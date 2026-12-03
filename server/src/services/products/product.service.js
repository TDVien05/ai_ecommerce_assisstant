import { appError } from '../../errors/index.js'
import * as productRepo from '../../repositories/products/product.repository.js'
import { withTransaction } from '../../repositories/database.js'

const missing = () => appError('PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm.')
const money = (value) => {
  const amount = Number(value)
  if (!Number.isSafeInteger(amount)) throw new Error('Unsafe integer in product data')
  return amount
}
// Cost reveals profit, so a staff account never receives it.
const forRole = (item, role) => {
  if (role !== 'STAFF') return item
  const { cost, ...rest } = item
  return rest
}
const view = (row) => ({
  id: row.id,
  sku: row.sku,
  name: row.name,
  description: row.description,
  price: money(row.price),
  cost: money(row.cost),
  stock: row.stock,
  variants: row.variants,
  imageUrl: row.image_url,
  isActive: row.is_active,
  tags: row.tags ?? [],
  season: row.season,
  category: row.category,
  createdAt: row.created_at,
})

export async function listProducts(shopId, { q, page = 1, limit = 50, includeInactive } = {}, role) {
  const activeOnly = includeInactive !== '1'
  const [rows, total] = await Promise.all([
    productRepo.list(shopId, { q, limit, offset: (page - 1) * limit, activeOnly }),
    productRepo.countList(shopId, { q, activeOnly }),
  ])
  return { items: rows.map((row) => forRole(view(row), role)), page, limit, total }
}

export async function getProduct(shopId, id, role) {
  const row = await productRepo.findById(shopId, id)
  if (!row) throw missing()
  return forRole(view(row), role)
}

export async function createProduct(shopId, data) {
  return view(await productRepo.create(shopId, data))
}

export async function updateProduct(shopId, id, patch) {
  if (!await productRepo.findById(shopId, id)) throw missing()
  const row = await productRepo.update(shopId, id, patch)
  if (!row) throw missing()
  return view(row)
}

/** Hiding keeps the row so past orders and reports still resolve; PATCH with is_active=true sells it again. */
export async function hideProduct(shopId, id) {
  if (!await productRepo.findById(shopId, id)) throw missing()
  const row = await productRepo.deactivate(shopId, id)
  if (!row) throw missing()
  return view(row)
}

/**
 * Import rows parsed from a spreadsheet. A row with an SKU updates that product, anything else is
 * created; the whole file commits or rolls back together.
 */
export async function importProducts(shopId, rows) {
  return withTransaction(async (client) => {
    let created = 0
    let updated = 0
    for (const row of rows) {
      const existing = row.sku ? await productRepo.findBySku(shopId, row.sku, client) : null
      if (existing) {
        await productRepo.update(shopId, existing.id,
          {
            name: row.name,
            description: row.description,
            price: row.price,
            cost: row.cost,
            stock: row.stock,
            tags: row.tags,
            season: row.season,
            category: row.category,
          }, client)
        updated += 1
      } else {
        await productRepo.create(shopId, row, client)
        created += 1
      }
    }
    return { created, updated }
  })
}
