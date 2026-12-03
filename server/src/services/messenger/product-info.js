// Product information sent to a customer is written here, from the database only. The model picks
// the products; none of its own words reach the message, so it cannot add a colour, size or feature.
import { findByIds } from '../../repositories/products/product.repository.js'

export const MAX_PRODUCTS_PER_REPLY = 3
const MAX_DESCRIPTION = 450
const CLOSING = 'Shop chỉ có các thông tin ghi ở trên. Bạn quan tâm mẫu nào ạ?'

export const formatVnd = (value) => `${Math.round(Number(value)).toLocaleString('vi-VN')} ₫`

const oneLine = (value) => (typeof value === 'string' ? value.normalize('NFC').replace(/\s+/gu, ' ').trim() : '')

function clip(text, limit) {
  if (text.length <= limit) return text
  const cut = text.slice(0, limit)
  return `${cut.slice(0, cut.lastIndexOf(' ') > 0 ? cut.lastIndexOf(' ') : limit)}…`
}

const options = (value) => (Array.isArray(value) ? value.map(oneLine).filter(Boolean).join(', ') : '')

/** Only the fields the shop filled in. A missing field is left out, never guessed. */
export function productFacts(row) {
  return {
    productId: row.id,
    name: oneLine(row.name),
    priceText: formatVnd(row.price),
    stock: row.stock,
    description: oneLine(row.description) || null,
    colors: options(row.variants?.color) || null,
    sizes: options(row.variants?.size) || null,
  }
}

function section(facts) {
  return [
    facts.name,
    `Giá: ${facts.priceText}`,
    `Tình trạng: ${facts.stock > 0 ? 'còn hàng' : 'hết hàng'}`,
    facts.colors && `Màu: ${facts.colors}`,
    facts.sizes && `Size: ${facts.sizes}`,
    facts.description && `Mô tả: ${clip(facts.description, MAX_DESCRIPTION)}`,
  ].filter(Boolean).join('\n')
}

export const composeProductReply = (facts) => [...facts.map(section), CLOSING].join('\n\n')

/** Active products of this shop in the order asked for. */
export async function findProductFacts(shopId, ids, db) {
  const wanted = [...new Set(ids)].slice(0, MAX_PRODUCTS_PER_REPLY)
  if (!wanted.length) return []
  const rows = new Map((await findByIds(shopId, wanted, db)).map((row) => [row.id, row]))
  return wanted.map((id) => rows.get(id)).filter((row) => row?.is_active).map(productFacts)
}

/** The message for these products as they are now, or null when none can be shown. */
export async function buildProductReply(shopId, ids, db) {
  const facts = await findProductFacts(shopId, ids, db)
  return facts.length ? { productIds: facts.map((item) => item.productId), content: composeProductReply(facts) } : null
}
