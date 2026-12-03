// Ordering through the Messenger bot: quote → customer confirms in a later message → the order is
// made automatically or after the owner approves. The caller never supplies an amount.
import { env } from '../../config/env.js'
import { appError, notFound } from '../../errors/index.js'
import { generatePaymentCode, paymentDeadline, vietQrUrl } from '../../lib/payment.js'
import { MAX_SHIPPING_ITEMS, quoteShipping } from '../../lib/shipping/fee.js'
import { findProvince, provinceMentioned } from '../../lib/shipping/provinces.js'
import { provinceCandidates } from '../../lib/shipping/placeHints.js'
import { normalizeProductText } from '../../lib/productText.js'
import { withTransaction } from '../../repositories/database.js'
import * as shopRepo from '../../repositories/shop/shop.repository.js'
import * as conversationRepo from '../../repositories/messenger/conversation.repository.js'
import * as customerRepo from '../../repositories/messenger/customer.repository.js'
import * as messageRepo from '../../repositories/messenger/message.repository.js'
import * as outbox from '../../repositories/messenger/messengerOutbox.repository.js'
import * as orderRepo from '../../repositories/orders/order.repository.js'
import * as requestRepo from '../../repositories/orders/orderRequest.repository.js'
import * as productRepo from '../../repositories/products/product.repository.js'
import * as cartRepo from '../../repositories/orders/orderCart.repository.js'
import { addAmount, priceItems } from './pricing.service.js'
import { missingSetup } from './order-setup.js'
import { connectedPage } from '../messenger/connection.service.js'
import { botDedupeKey, MAX_MESSENGER_TEXT_LENGTH } from '../messenger/draft.service.js'
import { publishMessengerChange } from '../messenger/inbox-events.js'
import * as texts from '../messenger/order-messages.js'
import { sendOrderMessages } from '../messenger/send.service.js'
import { requestProactiveScan } from '../assistant/proactive.service.js'

export const orderMessageKeys = (requestId) => [`order:${requestId}:text`, `order:${requestId}:qr`]

async function blocker(shopId, shop, db) {
  if (!shop || shop.is_demo) return 'demo_shop'
  const missing = missingSetup(shop)
  if (missing.length) return `missing_${missing[0]}`
  if (!connectedPage(await shopRepo.findByIdWithToken(shopId, db))) return 'page_not_connected'
  return null
}

const optionKey = (value) => normalizeProductText(value).replace(/^size /, '')

/** The listed option matching what the customer said, or null. Products without options accept none. */
function pickOption(options, value) {
  if (!Array.isArray(options) || !options.length) return { needed: false, value: null }
  const found = value ? options.find((option) => optionKey(String(option)) === optionKey(value)) : null
  return { needed: true, value: found ? String(found) : null, options: options.map(String) }
}

/**
 * Check a basket and recipient against current data and price them.
 * @returns {{ quote: object } | { reply: string } | { handover: string }}
 */
async function buildQuote(shopId, shop, { items, recipient }, db, { lock = false } = {}) {
  const quantity = items.reduce((total, item) => total + item.quantity, 0)
  if (quantity > MAX_SHIPPING_ITEMS) return { handover: 'too_many_items' }

  const products = new Map()
  const lines = []
  for (const item of items) {
    const product = products.get(item.productId) ?? await productRepo.findById(shopId, item.productId, db)
    if (!product?.is_active) throw appError('PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm đang bán. Hãy tìm lại sản phẩm.')
    products.set(item.productId, product)
    const size = pickOption(product.variants?.size, item.size)
    if (size.needed && !size.value) return { reply: texts.askOption(product.name, 'size', size.options) }
    const color = pickOption(product.variants?.color, item.color)
    if (color.needed && !color.value) return { reply: texts.askOption(product.name, 'màu', color.options) }
    lines.push({ productId: product.id, quantity: item.quantity, size: size.value, color: color.value })
  }

  const totals = new Map()
  for (const line of lines) totals.set(line.productId, (totals.get(line.productId) ?? 0) + line.quantity)
  for (const [productId, wanted] of totals) {
    const product = products.get(productId)
    if (product.stock < wanted) return { reply: texts.shortStock(product.name, product.stock) }
  }

  const priced = await priceItems(shopId, [...totals].map(([productId, count]) => ({ productId, quantity: count })), { client: db, lock })
  const byId = new Map(priced.products.map((product) => [product.id, product]))
  let subtotal = 0
  const detailed = lines.map((line) => {
    const { name, price, cost } = byId.get(line.productId)
    subtotal = addAmount(subtotal, price * line.quantity)
    return { ...line, name, unitPrice: price, unitCost: cost }
  })

  const shipping = quoteShipping({ from: shop.dispatch_province, to: recipient.province, quantity })
  if (!shipping.ok) return { handover: shipping.reason }
  return {
    quote: {
      items: detailed,
      ...recipient,
      province: shipping.destination,
      subtotal,
      shippingFee: shipping.fee,
      total: addAmount(subtotal, shipping.fee),
      shippingZone: shipping.zone,
      shippingFeeVersion: shipping.version,
    },
  }
}

const phoneNumber = (value) => {
  const digits = String(value ?? '').replace(/[\s.()-]/g, '').replace(/^\+84/, '0')
  return /^0\d{9}$/.test(digits) ? digits : null
}

async function lockContext(shopId, conversationId, db) {
  // Shop first, then conversation: the same lock order as automatic sending.
  const shop = await shopRepo.lockForOrdering(shopId, db)
  const conversation = await conversationRepo.lockById(shopId, conversationId, db)
  if (!conversation) throw notFound('Không tìm thấy hội thoại.')
  return { shop, conversation }
}

/** How many of the customer's latest messages may point to a province the server asks about. */
const HINT_MESSAGES = 3
/** A place name shared by more provinces than this says too little to list them. */
const MAX_CHOICES = 3

const sameText = (left, right) => normalizeProductText(left ?? '') === normalizeProductText(right ?? '')

/**
 * What the order has so far: this call's input over the saved cart over the customer's profile.
 * The province counts only when the customer named it, saved it, or confirmed the server's question.
 */
function collect(input, cart, customer, said, confirmedProvince) {
  const address = input.address ?? cart?.recipient_address ?? customer.address ?? null
  const recipient = {
    recipientName: input.recipientName ?? cart?.recipient_name ?? customer.name ?? null,
    recipientPhone: phoneNumber(input.phone) ?? cart?.recipient_phone ?? phoneNumber(customer.phone),
    recipientAddress: address,
    province: confirmedProvince ?? null,
  }
  if (!recipient.province) {
    const named = findProvince(input.province)
    // Only the customer's own words and saved address count; the address in `input` comes from the model.
    if (named && provinceMentioned([...said, customer.address ?? ''], named)) recipient.province = named
    // A new address may be in another province, so the saved one only follows the saved address.
    else if (cart?.province && (!input.address || sameText(input.address, cart.recipient_address))) recipient.province = cart.province
  }
  return recipient
}

/**
 * Bot step 1. Keeps what is known in the cart, then either asks for what is missing or saves a quote
 * and returns the server-built message for the customer.
 * `confirmedProvince` is set only by the server, after the customer agreed to its question.
 */
export async function quoteOrder({ shopId, conversationId, inboundMid }, input, { confirmedProvince } = {}) {
  return withTransaction(async (db) => {
    const { shop, conversation } = await lockContext(shopId, conversationId, db)
    const blocked = conversation.ai_paused ? 'ai_paused' : await blocker(shopId, shop, db)
    if (blocked) return { handover: blocked }
    const latest = await messageRepo.latestMessengerInbound(shopId, conversationId, shop.fb_page_id, db)
    if (!inboundMid || latest?.mid !== inboundMid || !latest.within_window) return { handover: 'stale_or_closed' }

    const open = await requestRepo.findAwaitingOrder(shopId, conversationId, db)
    if (open) return { reply: texts.awaitingOrder(open.payment_code) }

    const customer = await customerRepo.findById(shopId, conversation.customer_id, db)
    const cart = await cartRepo.findFresh(shopId, conversationId, db)
    const history = await messageRepo.listByConversation(shopId, conversationId, { limit: 20 }, db)
    const said = history.filter((row) => row.role === 'user').map((row) => row.content)
    const items = input.items?.length ? input.items : cart?.items ?? []
    // An unknown product id goes back to the model before anything is saved.
    for (const item of items) {
      const product = await productRepo.findById(shopId, item.productId, db)
      if (!product?.is_active) throw appError('PRODUCT_NOT_FOUND', 'Không tìm thấy sản phẩm đang bán. Hãy tìm lại sản phẩm.')
    }
    const recipient = collect(input, cart, customer, said, confirmedProvince)
    const missing = [
      !items.length && 'items', !recipient.recipientName && 'name', !recipient.recipientPhone && 'phone',
      !recipient.recipientAddress && 'address', !recipient.province && 'province',
    ].filter(Boolean)
    // Asked on its own, so that a plain "đúng" can only be answering this question.
    const candidates = missing.length === 1 && missing[0] === 'province'
      ? provinceCandidates([recipient.recipientAddress, ...said.slice(-HINT_MESSAGES).reverse()]) : []
    // Only a single candidate can be confirmed by "đúng"; several are listed for the customer to name one.
    const askedProvince = candidates.length === 1 ? candidates[0] : null
    await cartRepo.save(shopId, conversationId, { ...recipient, items, askedProvince }, db)
    if (askedProvince) return { reply: texts.confirmProvince(askedProvince) }
    if (candidates.length && candidates.length <= MAX_CHOICES) return { reply: texts.chooseProvince(candidates) }
    if (missing.length) return { reply: texts.askMissing(missing) }

    const built = await buildQuote(shopId, shop, { items, recipient }, db)
    if (!built.quote) return built
    return saveQuote(shopId, { conversation, pageId: shop.fb_page_id, inboundMid }, built.quote, db)
  })
}

/** The province the server is waiting for the customer to confirm, or null. */
export async function askedProvinceQuestion(shopId, conversationId) {
  const cart = await cartRepo.findFresh(shopId, conversationId)
  return cart?.asked_province
    ? { province: cart.asked_province, message: texts.confirmProvince(cart.asked_province) }
    : null
}

async function saveQuote(shopId, { conversation, pageId, inboundMid }, quote, db) {
  const message = texts.quoteText(quote)
  // A cut message would never match the stored quote, so the order could never be confirmed.
  if (Array.from(message).length > MAX_MESSENGER_TEXT_LENGTH) return { handover: 'quote_too_long' }
  await requestRepo.supersedeOpen(shopId, conversation.id, db)
  await requestRepo.insertQuote(shopId, {
    ...quote, conversationId: conversation.id, customerId: conversation.customer_id, pageId,
    quoteMid: inboundMid, quoteMessage: message,
  }, db)
  return { reply: message }
}

const unchanged = (request, quote) => Number(request.total) === quote.total
  && Number(request.shipping_fee) === quote.shippingFee
  && quote.items.length === request.items.length
  && quote.items.every((line, index) => {
    const before = request.items[index]
    return line.productId === before.productId && line.unitPrice === before.unitPrice && line.quantity === before.quantity
  })

const requestInput = (request) => ({
  items: request.items,
  recipient: {
    recipientName: request.recipient_name, recipientPhone: request.recipient_phone,
    recipientAddress: request.recipient_address, province: request.province,
  },
})

/** The order, the status change and the two queued messages commit together or not at all. */
async function placeOrder(shopId, shop, request, quote, decision, db) {
  const paymentCode = generatePaymentCode()
  const expiresAt = paymentDeadline()
  const order = await orderRepo.create(shopId, {
    customerId: request.customer_id, paymentCode, expiresAt,
    subtotal: quote.subtotal, shippingFee: quote.shippingFee, total: quote.total,
    shippingName: quote.recipientName, shippingPhone: quote.recipientPhone,
    shippingAddress: `${quote.recipientAddress}, ${quote.province}`,
    shippingZone: quote.shippingZone, shippingFeeVersion: quote.shippingFeeVersion,
  }, quote.items.map((line) => ({
    productId: line.productId, nameSnapshot: line.name, unitPrice: line.unitPrice, unitCost: line.unitCost,
    quantity: line.quantity,
    variant: Object.fromEntries(Object.entries({ size: line.size, color: line.color }).filter(([, value]) => value)),
  })), db)
  if (!await requestRepo.markOrdered(shopId, request.id, { ...decision, orderId: order.id }, db)) {
    throw appError('CONFLICT', 'Yêu cầu đặt hàng đã thay đổi.')
  }
  await cartRepo.remove(shopId, request.conversation_id, db)
  const customer = await customerRepo.findById(shopId, request.customer_id, db)
  await customerRepo.update(shopId, customer.id, {
    name: customer.name ? undefined : quote.recipientName,
    phone: quote.recipientPhone, address: `${quote.recipientAddress}, ${quote.province}`,
  }, db)

  // A pending draft was written before the order existed, so it is out of date now.
  await outbox.supersedeDraft(shopId, request.conversation_id, db)
  await queuePaymentMessages(shopId, shop, {
    conversationId: request.conversation_id, pageId: request.page_id, ownerId: decision.decidedBy ?? null,
    keys: orderMessageKeys(request.id), quote, paymentCode, expiresAt,
  }, db)
  return order
}

/** The transfer details and the QR, built from the account the shop has right now. */
async function queuePaymentMessages(shopId, shop, { conversationId, pageId, ownerId, keys, quote, paymentCode, expiresAt, resent = false }, db) {
  const account = { bankCode: shop.bank_code, accountNumber: shop.bank_account_number, accountName: shop.bank_account_name }
  const [textKey, qrKey] = keys
  const base = { conversationId, pageId, ownerId }
  await outbox.createOrderMessage(shopId, {
    ...base, dedupeKey: textKey, content: texts.paymentText({ quote, paymentCode, expiresAt, resent, ...account }),
  }, db)
  await outbox.createOrderMessage(shopId, {
    ...base, dedupeKey: qrKey, content: texts.qrCaption(paymentCode),
    imageUrl: vietQrUrl({ ...account, amount: quote.total, addInfo: paymentCode }),
  }, db)
}

/**
 * The customer asks for the transfer details again. Messages already sent keep the old account, so
 * they are built again from the current one. Keyed by the customer's message: one resend each.
 * @returns {{ resend: string[] } | { reply: string } | { handover: string }}
 */
export async function resendPayment({ shopId, conversationId, inboundMid }) {
  return withTransaction(async (db) => {
    const { shop, conversation } = await lockContext(shopId, conversationId, db)
    const blocked = conversation.ai_paused ? 'ai_paused' : await blocker(shopId, shop, db)
    if (blocked) return { handover: blocked }
    const latest = await messageRepo.latestMessengerInbound(shopId, conversationId, shop.fb_page_id, db)
    if (!inboundMid || latest?.mid !== inboundMid || !latest.within_window) return { handover: 'stale_or_closed' }
    const open = await requestRepo.findAwaitingRequest(shopId, conversationId, db)
    if (!open) return { reply: texts.NO_AWAITING_ORDER }
    if (open.page_id !== shop.fb_page_id) return { handover: 'page_changed' }

    const keys = orderMessageKeys(open.id).map((key) => `${key}:${inboundMid}`)
    if (!await outbox.findByDedupeKey(shopId, keys[0], db)) {
      await outbox.supersedeDraft(shopId, conversationId, db)
      await queuePaymentMessages(shopId, shop, {
        conversationId, pageId: open.page_id, ownerId: null, keys, resent: true,
        quote: { subtotal: Number(open.subtotal), shippingFee: Number(open.shipping_fee), total: Number(open.total) },
        paymentCode: open.payment_code, expiresAt: open.expires_at,
      }, db)
    }
    return { resend: keys }
  })
}

/** A payment code collision aborts the transaction, so the whole step is retried. */
async function withFreshCode(run) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await withTransaction(run)
    } catch (error) {
      if (attempt >= 3 || error?.code !== '23505' || error?.constraint !== 'orders_payment_code_key') throw error
    }
  }
}

/**
 * Bot step 2, after the customer replied to the quote. There is no argument: the server uses the
 * open quote of this conversation, and only if the customer has actually received it.
 * @returns {{ payment: string } | { pending: true } | { reply: string } | { handover: string }}
 */
export async function confirmOrder({ shopId, conversationId, inboundMid }) {
  const outcome = await withFreshCode(async (db) => {
    const { shop, conversation } = await lockContext(shopId, conversationId, db)
    const blocked = conversation.ai_paused ? 'ai_paused' : await blocker(shopId, shop, db)
    if (blocked) return { handover: blocked }
    const latest = await messageRepo.latestMessengerInbound(shopId, conversationId, shop.fb_page_id, db)
    if (!inboundMid || latest?.mid !== inboundMid || !latest.within_window) return { handover: 'stale_or_closed' }

    const request = await requestRepo.lockOpen(shopId, conversationId, db)
    if (request?.status === 'PENDING') return { pending: true }
    if (!request || !request.fresh || request.page_id !== shop.fb_page_id) {
      throw appError('CONFLICT', 'Chưa có báo giá còn hiệu lực. Hãy gọi quote_order trước.')
    }
    if (request.quote_mid === inboundMid) {
      throw appError('CONFLICT', 'Khách chưa thấy báo giá này. Chỉ tạo đơn sau khi khách nhắn tin xác nhận.')
    }
    const quoteMessage = await outbox.findByDedupeKey(shopId, botDedupeKey(shopId, request.quote_mid), db)
    if (quoteMessage?.status !== 'SENT' || quoteMessage.content !== request.quote_message) {
      throw appError('CONFLICT', 'Khách chưa nhận đúng bản báo giá. Hãy gọi quote_order để gửi lại.')
    }
    const open = await requestRepo.findAwaitingOrder(shopId, conversationId, db)
    if (open) return { reply: texts.awaitingOrder(open.payment_code) }

    const built = await buildQuote(shopId, shop, requestInput(request), db, { lock: true })
    if (!built.quote) return built
    if (!unchanged(request, built.quote)) {
      return saveQuote(shopId, { conversation, pageId: shop.fb_page_id, inboundMid }, built.quote, db)
    }

    const automatic = env.MESSENGER_AUTO_ORDER_ENABLED && shop.messenger_auto_order
      && await requestRepo.countDailyAutomatic(shopId, db) < env.MESSENGER_AUTO_ORDER_SHOP_LIMIT
    if (!automatic) {
      if (!await requestRepo.markPending(shopId, request.id, inboundMid, db)) throw appError('CONFLICT')
      // An older draft would tell the customer something that no longer applies.
      await outbox.supersedeDraft(shopId, conversationId, db)
      return { pending: true }
    }
    await placeOrder(shopId, shop, request, built.quote, { from: 'QUOTED', automatic: true, confirmMid: inboundMid }, db)
    return { payment: request.id }
  })
  if (outcome.pending || outcome.payment) {
    publishMessengerChange(shopId, conversationId, 'order')
    requestProactiveScan(shopId, { force: true })
  }
  return outcome
}

export const openQuoteMessage = (shopId, conversationId) => requestRepo.openQuoteMessage(shopId, conversationId)

const view = (row) => ({
  id: row.id,
  conversationId: row.conversation_id,
  status: row.status,
  items: row.items.map((line) => ({
    name: line.name, quantity: line.quantity, size: line.size, color: line.color, unitPrice: line.unitPrice,
  })),
  recipientName: row.recipient_name,
  recipientPhone: row.recipient_phone,
  recipientAddress: row.recipient_address,
  province: row.province,
  subtotal: Number(row.subtotal),
  shippingFee: Number(row.shipping_fee),
  total: Number(row.total),
  shippingZone: row.shipping_zone,
  shippingFeeVersion: row.shipping_fee_version,
  automatic: row.automatic,
  orderId: row.order_id,
  paymentCode: row.payment_code ?? null,
  orderStatus: row.order_status ?? null,
  createdAt: row.created_at,
})

export async function listOrderRequests(shopId, conversationId) {
  if (!await conversationRepo.findById(shopId, conversationId)) throw notFound('Không tìm thấy hội thoại.')
  return (await requestRepo.listForConversation(shopId, conversationId)).map(view)
}

const blockerMessages = {
  demo_shop: 'Cửa hàng dùng thử không tạo được đơn từ Messenger.',
  missing_bank: 'Cửa hàng chưa cấu hình tài khoản nhận tiền.',
  missing_dispatch_province: 'Cửa hàng chưa chọn tỉnh, thành phố gửi hàng.',
  missing_sepay: 'Cửa hàng chưa cấu hình SePay nên không xác nhận được thanh toán.',
  page_not_connected: 'Trang Facebook chưa kết nối.',
}

/**
 * The owner approves a pending request: everything is checked again, then the order is made and
 * the payment messages are sent. Approving twice returns the same order.
 * A paused conversation does not block this: the pause stops the bot, not the owner.
 */
export async function approveOrderRequest({ shopId, userId }, requestId) {
  const found = await requestRepo.findById(shopId, requestId)
  if (!found) throw notFound('Không tìm thấy yêu cầu đặt hàng.')
  const approved = await withFreshCode(async (db) => {
    const { shop } = await lockContext(shopId, found.conversation_id, db)
    const request = await requestRepo.lockById(shopId, requestId, db)
    if (request.status === 'ORDERED') return false
    if (request.status !== 'PENDING') throw appError('CONFLICT', 'Yêu cầu đặt hàng không còn chờ duyệt.')
    const blocked = await blocker(shopId, shop, db)
    if (blocked) throw appError('CONFLICT', blockerMessages[blocked])
    if (shop.fb_page_id !== request.page_id) throw appError('CONFLICT', 'Trang Facebook đã thay đổi.')
    // Checked before the order exists: an order the customer cannot be told about helps nobody.
    const latest = await messageRepo.latestMessengerInbound(shopId, request.conversation_id, request.page_id, db)
    if (!latest?.within_window) throw appError('MESSENGER_WINDOW_CLOSED', 'Đã quá 24 giờ kể từ tin cuối của khách nên chưa tạo đơn.')
    const open = await requestRepo.findAwaitingOrder(shopId, request.conversation_id, db)
    if (open) throw appError('CONFLICT', `Khách đang có đơn ${open.payment_code} chờ thanh toán.`)

    const built = await buildQuote(shopId, shop, requestInput(request), db, { lock: true })
    if (!built.quote || !unchanged(request, built.quote)) {
      throw appError('CONFLICT', 'Giá, phí giao hàng hoặc tồn kho đã thay đổi nên chưa tạo đơn. Bạn từ chối yêu cầu này rồi nhắn khách đặt lại.')
    }
    await placeOrder(shopId, shop, request, built.quote, { from: 'PENDING', automatic: false, decidedBy: userId }, db)
    return true
  })
  if (approved) {
    publishMessengerChange(shopId, found.conversation_id, 'order')
    requestProactiveScan(shopId, { force: true })
  }
  // On a repeated approval this only sends what has not been sent yet.
  const deliveries = await sendOrderMessages(shopId, orderMessageKeys(requestId))
  const [request] = (await requestRepo.listForConversation(shopId, found.conversation_id))
    .filter((row) => row.id === requestId)
  return { request: view(request), deliveries }
}

/** Nothing is sent to the customer when the owner rejects a request. */
export async function rejectOrderRequest({ shopId, userId }, requestId) {
  const found = await requestRepo.findById(shopId, requestId)
  if (!found) throw notFound('Không tìm thấy yêu cầu đặt hàng.')
  const rejected = await requestRepo.markRejected(shopId, requestId, userId)
  if (rejected) await cartRepo.remove(shopId, rejected.conversation_id)
  if (!rejected) {
    if (found.status === 'REJECTED') return { request: view(found) }
    throw appError('CONFLICT', 'Yêu cầu đặt hàng không còn chờ duyệt.')
  }
  publishMessengerChange(shopId, rejected.conversation_id, 'order')
  requestProactiveScan(shopId, { force: true })
  return { request: view(rejected) }
}
