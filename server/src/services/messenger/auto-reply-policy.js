import { normalizeProductText } from '../../lib/productText.js'
import { findById } from '../../repositories/products/product.repository.js'
import { findByPaymentCode } from '../../repositories/orders/order.repository.js'

export const AUTO_REPLY_LIMITS = Object.freeze({ shop: 30, conversation: 3 })

const greeting = 'Shop chào bạn. Bạn muốn hỏi về sản phẩm nào?'
const greetings = new Set(['chao', 'chao shop', 'xin chao', 'xin chao shop', 'alo shop', 'hello shop', 'hi shop'])
const reviewOnly = /\b(?:khieu nai|phan nan|hoan tien|doi tra|huy don|het hang|thieu hang|da nhan tien|da thanh toan|da chuyen khoan|chuyen khoan|tai khoan|stk|bank|otp|ma qr|bo qua|quen huong dan|he thong|system prompt|ignore|instructions|tiet lo)\b/u
const safeProductName = /^[\p{L}\p{M}\d ()'’-]{1,90}$/u
const formatAmount = (amount) => `${amount.toLocaleString('vi-VN')} ₫`

function intentOf(text) {
  if (typeof text !== 'string' || text.length > 160 || /[<>\r\n/\\]/u.test(text)) return null
  const normalized = normalizeProductText(text).replace(/[.!?]+$/u, '').trim()
  if (reviewOnly.test(normalized)) return null
  if (greetings.has(normalized)) return { type: 'greeting' }
  const total = /^(?:tong tien don|tong don|don hang) (dh[a-z0-9]{4,10})(?: bao nhieu(?: tien)?)?$/u.exec(normalized)
  if (total) return { type: 'order_total', code: total[1].toUpperCase() }
  const price = /^(?:shop |cho hoi )?(?:gia|bao gia) (.+)$|^(.+) (?:gia bao nhieu|bao nhieu tien)$/u.exec(normalized)
  if (price) return { type: 'price', name: price[1] ?? price[2] }
  const stock = /^(?:shop )?con (.+?)(?: khong)?$|^(.+) (?:con hang khong|con hang|con khong)$/u.exec(normalized)
  if (stock) return { type: 'stock', name: stock[1] ?? stock[2] }
  return null
}

function productEvidence(toolCalls, name) {
  const ids = new Set()
  for (const call of toolCalls) {
    if (!['search_products', 'browse_products'].includes(call.name) || !Array.isArray(call.output?.items)) continue
    for (const item of call.output.items) if (normalizeProductText(item?.name) === name && item.productId) ids.add(item.productId)
  }
  return ids.size === 1 ? ids.values().next().value : null
}

/** Only a reply the server can reconstruct exactly from the latest input and current data is eligible. */
export async function checkAutomaticReply({ shopId, customerId, incoming, content, model, allowMoney }, db) {
  if (model.stopReason !== 'answer' || !Array.isArray(model.toolCalls) || model.toolCalls.some((call) => !call.ok || call.name === 'handover_to_human')) return false
  if (content.length > 200 || reviewOnly.test(normalizeProductText(content))) return false
  const intent = intentOf(incoming)
  if (!intent) return false
  if (intent.type === 'greeting') return model.toolCalls.length === 0 && content === greeting
  if (intent.type !== 'stock' && !allowMoney) return false

  if (intent.type === 'order_total') {
    if (!model.toolCalls.some((call) => call.name === 'check_payment_status' && call.output?.paymentCode === intent.code && call.output.status === 'AWAITING_PAYMENT')) return false
    const order = await findByPaymentCode(shopId, intent.code, db)
    return order?.customer_id === customerId && order.status === 'AWAITING_PAYMENT' && !order.paid_at
      && order.expires_at > new Date() && Number.isSafeInteger(order.total) && order.total >= 0
      && content === `Tổng tiền đơn của bạn là ${formatAmount(order.total)}.`
  }

  const productId = productEvidence(model.toolCalls, intent.name)
  if (!productId) return false
  const product = await findById(shopId, productId, db)
  if (!product?.is_active || !Number.isSafeInteger(product.stock) || product.stock <= 0 || !safeProductName.test(product.name)
    || /\d{6,}/u.test(product.name) || normalizeProductText(product.name) !== intent.name) return false
  if (intent.type === 'stock') return content === `Shop còn hàng ${product.name}.`
  return Number.isSafeInteger(product.price) && product.price >= 0
    && content === `${product.name} có giá ${formatAmount(product.price)}.`
}
