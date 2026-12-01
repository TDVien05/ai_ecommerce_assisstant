import { env } from '../../config/env.js'
import { normalizeProductText } from '../../lib/productText.js'
import { findById } from '../../repositories/products/product.repository.js'
import { findByPaymentCode } from '../../repositories/orders/order.repository.js'

export const AUTO_REPLY_LIMITS = Object.freeze({
  shop: env.MESSENGER_AUTO_SEND_SHOP_LIMIT,
  conversation: env.MESSENGER_AUTO_SEND_CONVERSATION_LIMIT,
})

const greeting = 'Shop chào bạn. Bạn muốn hỏi về sản phẩm nào?'
const greetings = new Set(['hi', 'hello', 'alo', 'chao', 'chao ban', 'chao shop', 'xin chao', 'xin chao shop', 'alo shop', 'hello shop', 'hi shop', 'shop oi'])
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

// Checks for advice written by the model (docs/tools.md, 2.1).
const MAX_ADVICE_LENGTH = 500
const MAX_ADVICE_INPUT_LENGTH = 1000
const link = /https?:|www\.|[\p{L}\d-]\.(?:com|vn|net|org|me|ly|io)(?![\p{L}\d])/iu
const paymentClaim = /\b(?:thanh toan|nhan (?:duoc )?(?:tien|khoan)|ghi nhan|dat coc|chuyen tien|len don|tao don|chot don)\b/u
const promise = /\b(?:giam|khuyen mai|uu dai|sale|free ?ship|mien phi|bao hanh|doi (?:size|mau|tra)|tra hang|hoan lai|giao (?:hang )?(?:trong|ngay|nhanh|som)|ship (?:trong|ngay)|nhan hang (?:trong|sau)|hoa toc|cam ket|dam bao)\b|%/u
// These two keep their accents: without them "có sản phẩm" reads as "có sẵn" and "tầng" as "tặng".
const gift = /(?<!\p{L})tặng(?!\p{L})/iu
// Exact availability and quantities are only sent through the verified stock template.
const stockClaim = /(?<!\p{L})(?:còn hàng|còn lại|tồn kho|sẵn hàng|có sẵn|còn \d+)(?!\p{L})/iu
const moneyToken = /(?<![\p{L}\d.,])\d+(?:[.,]\d+)*\s*(?:₫|(?:vnđ|vnd|đồng|nghìn|ngàn|triệu|tr|đ|k)(?![\p{L}\d]))|(?<![\p{L}\d.,])\d{1,3}(?:[.,]\d{3})+(?![\p{L}\d])/giu
const amountKey = (text) => text.toLowerCase().replace(/\s+/gu, '').replace(/(?:₫|vnđ|vnd|đồng|đ)$/u, '')

/** Amounts the server formatted for the tools of this turn. The model may only copy these. */
function toolAmounts(toolCalls) {
  const amounts = new Set()
  for (const { output } of toolCalls) {
    const items = Array.isArray(output?.items) ? output.items : []
    for (const text of [output?.totalText, ...items.map((item) => item?.priceText)]) {
      if (typeof text === 'string') amounts.add(amountKey(text.normalize('NFC')))
    }
  }
  return amounts
}

/** Why free-form advice must wait for the owner, or null when it may be sent. No database access. */
export function adviceHoldReason({ content, toolCalls, allowMoney }) {
  const text = content.normalize('NFC')
  if (!text.trim() || text.length > MAX_ADVICE_LENGTH) return 'length'
  if (link.test(text)) return 'link'
  const plain = normalizeProductText(text)
  if (reviewOnly.test(plain)) return 'review_topic'
  if (paymentClaim.test(plain)) return 'payment_claim'
  if (promise.test(plain) || gift.test(text)) return 'promise'
  if (stockClaim.test(text)) return 'stock_claim'

  const quoted = text.match(moneyToken) ?? []
  if (quoted.length) {
    if (!allowMoney) return 'money_disabled'
    const known = toolAmounts(toolCalls)
    if (!quoted.every((token) => known.has(amountKey(token)))) return 'unverified_amount'
  }
  const rest = text.replace(moneyToken, ' ')
  // Phone and account numbers, also when written in groups.
  if (/\d{6,}/u.test(rest.replace(/(?<=\d)[ .-]+(?=\d)/gu, ''))) return 'long_number'
  // An amount without a recognised unit, or written in words.
  if (/\d{4,}|(?:giá|tổng|phí|ship|tiền)[^\d.!?\n]{0,15}\d|(?<![\p{L}])(?:nghìn|ngàn|triệu)(?![\p{L}])/iu.test(rest)) {
    return 'unverified_amount'
  }
  return null
}

/**
 * A question about one known product (stock or price) or one order total needs the exact reply the
 * server can rebuild from current data. Every other reply must pass adviceHoldReason.
 */
export async function checkAutomaticReply({ shopId, customerId, incoming, content, model, allowMoney }, db) {
  if (model.stopReason !== 'answer' || !Array.isArray(model.toolCalls) || model.toolCalls.some((call) => !call.ok || call.name === 'handover_to_human')) return false
  if (typeof incoming !== 'string' || incoming.length > MAX_ADVICE_INPUT_LENGTH) return false
  if (/[<>]/u.test(incoming) || reviewOnly.test(normalizeProductText(incoming))) return false
  const advice = () => adviceHoldReason({ content, toolCalls: model.toolCalls, allowMoney }) === null
  const intent = intentOf(incoming)
  if (!intent || intent.type === 'greeting') return advice()
  const productId = intent.type === 'order_total' ? null : productEvidence(model.toolCalls, intent.name)
  // "Shop còn áo khoác nào không" matches the pattern but names no single product.
  if (intent.type !== 'order_total' && !productId) return advice()
  if (content.length > MAX_ADVICE_LENGTH || reviewOnly.test(normalizeProductText(content))) return false
  if (intent.type !== 'stock' && !allowMoney) return false

  if (intent.type === 'order_total') {
    if (!model.toolCalls.some((call) => call.name === 'check_payment_status' && call.output?.paymentCode === intent.code && call.output.status === 'AWAITING_PAYMENT')) return false
    const order = await findByPaymentCode(shopId, intent.code, db)
    return order?.customer_id === customerId && order.status === 'AWAITING_PAYMENT' && !order.paid_at
      && order.expires_at > new Date() && Number.isSafeInteger(order.total) && order.total >= 0
      && content === `Tổng tiền đơn của bạn là ${formatAmount(order.total)}.`
  }

  const product = await findById(shopId, productId, db)
  if (!product?.is_active || !Number.isSafeInteger(product.stock) || product.stock <= 0 || !safeProductName.test(product.name)
    || /\d{6,}/u.test(product.name) || normalizeProductText(product.name) !== intent.name) return false
  if (intent.type === 'stock') return content === `Shop còn hàng ${product.name}.`
  return Number.isSafeInteger(product.price) && product.price >= 0
    && content === `${product.name} có giá ${formatAmount(product.price)}.`
}
