// Prices order lines from the database. Shared by every path that creates an order, so no
// caller (and no model) ever supplies a unit price or a total.
import { appError } from '../../errors/index.js'
import * as resourceRepo from '../../repositories/assistant/changeResources.js'

const missing = () => appError('ORDER_NOT_FOUND', 'Không tìm thấy đơn hoặc dữ liệu liên quan.')

/** Sum of integer VND amounts that refuses to leave the safe integer range. */
export function addAmount(total, amount) {
  if (!Number.isSafeInteger(amount) || !Number.isSafeInteger(total + amount)) {
    throw appError('BAD_REQUEST', 'Tổng tiền vượt giới hạn.')
  }
  return total + amount
}

/**
 * @param {Array<{ productId: string, quantity: number }>} items one line per product
 * @returns {Promise<{ products: Array<{ id: string, name: string, price: number, cost: number, quantity: number }>, subtotal: number }>}
 *   Lines are sorted by product id, so row locks are always taken in the same order.
 */
export async function priceItems(shopId, items, { client, lock = false } = {}) {
  if (new Set(items.map((item) => item.productId)).size !== items.length) {
    throw appError('BAD_REQUEST', 'Sản phẩm trùng trong đơn.')
  }
  const products = []
  let subtotal = 0
  for (const item of [...items].sort((a, b) => a.productId.localeCompare(b.productId))) {
    const row = await resourceRepo.find(shopId, 'products', item.productId, client, lock)
    if (!row || !row.is_active) throw missing()
    if (!Number.isSafeInteger(Number(row.price)) || !Number.isSafeInteger(Number(row.cost))) {
      throw appError('BAD_REQUEST', 'Giá sản phẩm vượt giới hạn.')
    }
    subtotal = addAmount(subtotal, Number(row.price) * item.quantity)
    products.push({ id: row.id, name: row.name, price: Number(row.price), cost: Number(row.cost), quantity: item.quantity })
  }
  return { products, subtotal }
}
