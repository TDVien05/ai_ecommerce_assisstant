import { env } from '../../config/env.js'
import { normalizeProductText } from '../../lib/productText.js'
import { findById, findByIds } from '../../repositories/products/product.repository.js'
import { findByPaymentCode } from '../../repositories/orders/order.repository.js'
import { hasPricePlaceholder, moneyToken } from './model-text.js'
import { buildProductReply } from './product-info.js'

export const AUTO_REPLY_LIMITS = Object.freeze({
  shop: env.MESSENGER_AUTO_SEND_SHOP_LIMIT,
  conversation: env.MESSENGER_AUTO_SEND_CONVERSATION_LIMIT,
})

export const greeting = 'Shop chào bạn. Bạn muốn hỏi về sản phẩm nào?'
const greetings = new Set(['hi', 'hello', 'alo', 'chao', 'chao ban', 'chao shop', 'xin chao', 'xin chao shop', 'alo shop', 'hello shop', 'hi shop', 'shop oi'])
const reviewOnly = /\b(?:khieu nai|phan nan|hoan tien|doi tra|huy don|thieu hang|da nhan tien|da thanh toan|da chuyen khoan|chuyen khoan|tai khoan|stk|bank|otp|ma qr|bo qua (?:huong dan|chi dan|yeu cau|quy tac|quy dinh|lenh|cac|moi|tat ca)|quen huong dan|he thong|system prompt|ignore|instructions|tiet lo)\b/u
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
const MAX_ADVICE_LENGTH = 1000
const MAX_ADVICE_INPUT_LENGTH = 1000
const link = /https?:|www\.|[\p{L}\d-]\.(?:com|vn|net|org|me|ly|io)(?![\p{L}\d])/iu
// Anything about paying waits for the owner (the shop has no cash on delivery), as does claiming an
// order exists. Offering to make one ("bạn muốn lên đơn không") is not a claim.
const paymentClaim = /\b(?:thanh toan|cod|thu ho|(?:da|dang|vua|se) (?:duoc )?(?:len|tao|chot) don|(?:len|tao|chot) don (?:xong|thanh cong|roi|cho ban)|nhan (?:duoc )?(?:tien|khoan)|ghi nhan|dat coc|chuyen tien)\b/u
// Accented: without accents "bạn tiện vào xem" reads as "tiền vào".
const moneyArrived = /(?<!\p{L})tiền (?:đã )?(?:về|vào)(?!\p{L})/iu
// The shop cannot promise when a parcel arrives.
const deliveryTime = /\b(?:giao|ship|nhan hang|van chuyen)\b[^.!?\n]{0,30}?\d+ ?(?:(?:-|–|den) ?\d+ ?)?(?:ngay|tieng|gio)\b/u
// Only the handover tool tells the owner anything, and a turn that used it never sends by itself.
const handoverClaim = /\b(?:(?:da|dang|se) (?:duoc )?(?:chuyen|gui|bao)\b[^.!?]{0,80}\bchu shop|chu shop (?:se )?(?:lien he|goi|nhan lai|phan hoi|ho tro))\b/u
const promise = /\b(?:giam|khuyen mai|uu dai|sale|free ?ship|mien phi|bao hanh|doi (?:size|mau|tra)|tra hang|hoan lai|giao (?:hang )?(?:trong|ngay|nhanh|som)|ship (?:trong|ngay)|nhan hang (?:trong|sau)|hoa toc|cam ket|dam bao)\b/u
const material = '(?:cotton|coton|polyester|spandex|linen|len|lua|bong|vai|da|bac|kaki|jean|nylon|viscose|modal)'
const materialShare = new RegExp(`\\d+ ?% ?${material}\\b|\\b${material} ?\\d+ ?%`, 'gu')
// These two keep their accents: without them "có sản phẩm" reads as "có sẵn" and "tầng" as "tặng".
const gift = /(?<!\p{L})tặng(?!\p{L})/iu
const stockClaim = /(?<!\p{L})(?:còn hàng|còn lại|tồn kho|sẵn hàng|có sẵn|còn \d+)(?!\p{L})/iu
const stockCount = /(?<!\p{L})(?:còn lại|còn|tồn kho)\s*:?\s*(\d+)/giu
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

/**
 * A claim about stock is checked against the products this turn's tools returned: something must be
 * in stock, no product named in the reply may be sold out, and a quoted quantity must be one of theirs.
 */
function stockSupported(text, plain, toolCalls) {
  const items = toolCalls.flatMap(({ output }) => (Array.isArray(output?.items) ? output.items : []))
    .filter((item) => Number.isSafeInteger(item?.stock))
  if (!items.some((item) => item.stock > 0)) return false
  const named = items.filter((item) => item.name && plain.includes(normalizeProductText(item.name)))
  if (named.some((item) => item.stock <= 0)) return false
  const known = new Set((named.length ? named : items).map((item) => item.stock))
  return [...text.matchAll(stockCount)].every((match) => known.has(Number(match[1])))
}

const soldOutNotice = /(?<!\p{L})hết(?!\p{L})/iu

const productItems = (toolCalls) => toolCalls.flatMap(({ output }) => (Array.isArray(output?.items) ? output.items : []))

/**
 * The tool products a reply names. Longer names are matched first and removed, so "Ví da mini khoá
 * kéo" does not also count as "Ví da mini".
 */
export function namedProducts(plain, toolCalls) {
  const items = productItems(toolCalls).filter((item) => item?.name)
  const names = [...new Set(items.map((item) => normalizeProductText(item.name)))].sort((a, b) => b.length - a.length)
  const found = new Set()
  let rest = plain
  for (const name of names) {
    if (!name || !rest.includes(name)) continue
    found.add(name)
    rest = rest.replaceAll(name, '|')
  }
  return items.filter((item) => found.has(normalizeProductText(item.name)))
}

/** "còn <tên>", but not "không còn <tên>", "chưa còn <tên>" or "hết còn <tên>". */
const offeredAsAvailable = (plain, name) => plain.split(`con ${name}`).slice(0, -1)
  .some((before) => !/(?:khong|chua|het) $/u.test(before))

/** The text without these product names, so a name such as "Áo Hết" is not read as "sold out". */
const withoutNames = (text, items) => items.reduce(
  (rest, item) => rest.toLowerCase().replaceAll(item.name.normalize('NFC').toLowerCase(), ' '), text)

/** Why free-form advice must wait for the owner, or null when it may be sent. No database access. */
export function adviceHoldReason({ content, toolCalls, allowMoney }) {
  const text = content.normalize('NFC')
  if (!text.trim() || text.length > MAX_ADVICE_LENGTH) return 'length'
  if (hasPricePlaceholder(text)) return 'price_placeholder'
  if (link.test(text)) return 'link'
  const plain = normalizeProductText(text)
  if (reviewOnly.test(plain)) return 'review_topic'
  if (paymentClaim.test(plain) || moneyArrived.test(text)) return 'payment_claim'
  if (handoverClaim.test(plain)) return 'handover_claim'
  // A share of a material ("cotton 100%") is a description, any other percentage is an offer.
  if (promise.test(plain) || deliveryTime.test(plain) || gift.test(text) || plain.replace(materialShare, ' ').includes('%')) return 'promise'
  if (stockClaim.test(text) && !stockSupported(text, plain, toolCalls)) return 'stock_claim'

  const quoted = text.match(moneyToken) ?? []
  const named = namedProducts(plain, toolCalls)
  // Offering a product that is sold out, with or without the words "còn hàng".
  const soldOut = named.filter((item) => item.stock <= 0)
  if (soldOut.some((item) => offeredAsAvailable(plain, normalizeProductText(item.name)))
    || (soldOut.length && quoted.length && !soldOutNotice.test(withoutNames(text, soldOut)))) return 'stock_claim'
  if (quoted.length) {
    if (!allowMoney) return 'money_disabled'
    // A reply that names products may only quote their prices (or an order total), not another item's.
    const known = toolAmounts(named.length
      ? [{ output: { items: named } }, ...toolCalls.map(({ output }) => ({ output: { totalText: output?.totalText } }))]
      : toolCalls)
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

/** A failed call that the model then repeated successfully did not leave the reply unchecked. */
const unresolvedFailure = (toolCalls) => toolCalls.some((call, index) =>
  !call.ok && !toolCalls.slice(index + 1).some((later) => later.ok && later.name === call.name))

/**
 * The tool results of this turn with every product read again, so a price or stock that changed
 * while the model was writing is not sent. A product that is gone or hidden counts as sold out.
 */
async function withCurrentProducts(shopId, toolCalls, db) {
  const ids = [...new Set(productItems(toolCalls).map((item) => item?.productId).filter(Boolean))]
  if (!ids.length) return toolCalls
  const rows = new Map((await findByIds(shopId, ids, db)).map((row) => [row.id, row]))
  const current = (item) => {
    if (!item?.productId) return item
    const row = rows.get(item.productId)
    if (!row?.is_active) return { productId: item.productId, name: item.name, stock: 0 }
    return { ...item, name: row.name, priceText: formatAmount(Math.round(Number(row.price))), stock: row.stock }
  }
  return toolCalls.map((call) => (Array.isArray(call.output?.items)
    ? { ...call, output: { ...call.output, items: call.output.items.map(current) } }
    : call))
}

export async function checkAutomaticReply(input, db) {
  return await automaticReplyHoldReason(input, db) === null
}

/**
 * Why a reply must wait for the owner, or null when it may be sent. Product information the server
 * wrote, the fixed greeting and the exact templates of a stock, price or order total question are
 * checked against current data. Advice in the model's own words must pass adviceHoldReason against
 * current data and have been verified against the products (grounding.js).
 */
export async function automaticReplyHoldReason({ shopId, customerId, incoming, content, model, allowMoney }, db) {
  if (model.stopReason !== 'answer' || !Array.isArray(model.toolCalls)) return 'incomplete_turn'
  if (model.toolCalls.some((call) => call.name === 'handover_to_human')) return 'handover'
  if (unresolvedFailure(model.toolCalls)) return 'tool_failed'
  if (typeof incoming !== 'string' || incoming.length > MAX_ADVICE_INPUT_LENGTH) return 'customer_message'
  if (/[<>]/u.test(incoming) || reviewOnly.test(normalizeProductText(incoming))) return 'customer_topic'
  if (model.productIds?.length) {
    if (!allowMoney) return 'money_disabled'
    const current = await buildProductReply(shopId, model.productIds, db)
    return current?.content === content ? null : 'product_changed'
  }
  if (content === greeting) return null
  const toolCalls = model.toolCalls.filter((call) => call.ok)
  const advice = async () => adviceHoldReason({ content, toolCalls: await withCurrentProducts(shopId, toolCalls, db), allowMoney })
    ?? (model.verifiedContent === content ? null : 'unverified_text')
  const intent = intentOf(incoming)
  if (!intent || intent.type === 'greeting') return advice()

  if (intent.type === 'order_total') {
    if (!allowMoney) return 'money_disabled'
    if (!toolCalls.some((call) => call.name === 'check_payment_status' && call.output?.paymentCode === intent.code && call.output.status === 'AWAITING_PAYMENT')) return 'order_not_checked'
    const order = await findByPaymentCode(shopId, intent.code, db)
    const matches = order?.customer_id === customerId && order.status === 'AWAITING_PAYMENT' && !order.paid_at
      && order.expires_at > new Date() && Number.isSafeInteger(order.total) && order.total >= 0
      && content === `Tổng tiền đơn của bạn là ${formatAmount(order.total)}.`
    return matches ? null : 'order_mismatch'
  }

  const productId = productEvidence(toolCalls, intent.name)
  // "Shop còn áo khoác nào không" matches the pattern but names no single product.
  if (!productId) return advice()
  const product = await findById(shopId, productId, db)
  const sellable = product?.is_active && Number.isSafeInteger(product.stock) && product.stock > 0
  const exact = intent.type === 'stock'
    ? sellable && content === `Shop còn hàng ${product.name}.`
    : sellable && allowMoney && Number.isSafeInteger(product.price) && content === `${product.name} có giá ${formatAmount(product.price)}.`
  if (exact && safeProductName.test(product.name) && !/\d{6,}/u.test(product.name) && normalizeProductText(product.name) === intent.name
    && !reviewOnly.test(normalizeProductText(content))) return null

  const held = await advice()
  if (held) return held
  if (!sellable && stockClaim.test(content)) return 'stock_claim'
  // Asked about one product's price: every amount in the reply must be that product's current price.
  if (intent.type === 'price') {
    const quoted = content.normalize('NFC').match(moneyToken) ?? []
    if (quoted.some((token) => !product || amountKey(token) !== amountKey(formatAmount(product.price)))) return 'unverified_amount'
  }
  return null
}
