// A customer says they have paid. The answer comes from the order in the database, never from the
// model or from a picture: confirmed when the bank has reported the money, otherwise a request for
// the transfer screenshot, and a screenshot opens a fraud case for the owner.
import * as orderRepo from '../../repositories/orders/order.repository.js'
import * as customerRepo from '../../repositories/messenger/customer.repository.js'
import * as shopRepo from '../../repositories/shop/shop.repository.js'
import * as fraudRepo from '../../repositories/payments/fraudCheck.repository.js'
import { withTransaction } from '../../repositories/database.js'
import { createAlert, publishAlert } from '../alerts/alerts.service.js'
import { assessReceipt, readReceipt } from './receipt.service.js'
import { imageUrlOf } from './receipt-image.js'
import * as texts from '../messenger/order-messages.js'
import { normalizeProductText } from '../../lib/productText.js'

/** Pictures read for one order, so a customer cannot spend the shop's AI budget on photos. */
const MAX_RECEIPT_READS = 3
const PAID = new Set(['PAID', 'SHIPPING', 'SHIPPED', 'LIKELY_DELIVERED', 'DELIVERED', 'FOLLOWED_UP', 'COMPLETED'])
const UNPAID = new Set(['AWAITING_PAYMENT', 'EXPIRED'])

const plain = (text) => normalizeProductText(String(text ?? '').normalize('NFC')).replace(/[^a-z0-9?]+/g, ' ').trim()

const money = '(?:chuyen khoan|chuyen tien|ck|thanh toan|banking|bank|chuyen)'
const filler = '(?: (?:tien|khoan|cho|shop|ban|minh|em|xong))*'
const done = new RegExp(`\\b${money}${filler} (?:roi|xong)\\b(?! moi\\b)`)
const sent = /\bda (?:chuyen khoan|chuyen tien|ck|thanh toan)\b/
/** A negation counts only right before the verb: "ck rồi mà chưa thấy xác nhận" is still a claim. */
const denied = new RegExp(`\\b(?:chua|khong|ko)(?: kip| the| duoc)? ${money}\\b`)

/** A statement that the money was sent, not a plain question or a denial. */
export function isPaymentClaim(text) {
  const words = plain(text)
  if (words.length > 200 || denied.test(words)) return false
  return done.test(words) || (sent.test(words) && !words.includes('?'))
}

const received = /\b(?:nhan|thay|co)\b[a-z ]*\b(?:tien|ck|chuyen khoan)\b[a-z ]*\bchua\b|\b(?:tien|ck|chuyen khoan)\b[a-z ]*\b(?:ve|vao|nhan duoc) chua\b/

/** Asks whether the shop got the money, so a status lookup by the model answers it. */
export const asksIfReceived = (text) => received.test(plain(text))

async function latestOrder(shopId, psid) {
  const customer = await customerRepo.findByPsid(shopId, psid)
  return customer ? orderRepo.findLatestForCustomer(shopId, customer.id) : null
}

/** The reply the order itself supports, or null when this order says nothing about a payment. */
export function statusReply(order) {
  if (!order) return null
  if (PAID.has(order.status)) return texts.paymentReceived(order)
  return UNPAID.has(order.status) ? texts.askReceipt(order.payment_code) : null
}

async function openCase(shopId, order, assessment, inboundMid, reading) {
  const result = await withTransaction(async (db) => {
    // The bank's webhook may have arrived while the picture was being read.
    const current = await orderRepo.findOrder(shopId, order.payment_code, db, true)
    if (!UNPAID.has(current?.status)) return { paid: current }
    await orderRepo.setRiskLevel(shopId, order.id, assessment.level === 'high' ? 'HIGH' : 'MEDIUM', db)
    await fraudRepo.record(shopId, {
      provider: 'messenger', externalId: inboundMid, level: assessment.level === 'high' ? 'HIGH' : 'MEDIUM',
      rule: 'transfer_receipt', reason: assessment.reasons.join(' ').slice(0, 1000), metadata: { orderId: order.id, reading },
    }, db)
    return createAlert(shopId, {
      eventKey: `receipt:${order.id}`, level: assessment.level, orderId: order.id,
      title: `${assessment.level === 'high' ? 'Nghi lừa đảo: kiểm tra' : 'Kiểm tra'} chuyển khoản đơn ${order.payment_code}`,
      reasons: assessment.reasons,
    }, { client: db })
  })
  publishAlert(shopId, result.events)
  return result
}

/**
 * A picture is a receipt when the server asked for one, or when the customer says they have paid in
 * the messages still waiting for an answer: both are often sent together, before the shop can ask.
 */
function expectsReceipt(history, order) {
  const asked = texts.askReceipt(order.payment_code)
  if (history.some((row) => row.role === 'assistant' && row.content === asked)) return true
  const answered = history.findLastIndex((row) => row.role === 'assistant')
  return history.slice(answered + 1).some((row) => row.role === 'user' && isPaymentClaim(row.content))
}

/**
 * Answer a turn about a payment, or null to leave it to the usual bot.
 * @returns {Promise<{ reply: string, handover: boolean } | null>}
 */
export async function answerPaymentTurn({ shopId, psid, history, inboundMid, read = readReceipt }) {
  const latest = history.findLast((row) => row.role === 'user')?.content
  const imageUrl = imageUrlOf(latest)
  if (!imageUrl && !isPaymentClaim(latest)) return null
  const order = await latestOrder(shopId, psid)
  if (!imageUrl) {
    const reply = statusReply(order)
    return reply && { reply, handover: false }
  }
  // Any other photo goes to the usual bot.
  if (!order || !expectsReceipt(history, order)) return null
  if (!UNPAID.has(order.status)) {
    const reply = statusReply(order)
    return reply && { reply, handover: false }
  }
  if (await fraudRepo.countReceiptReads(shopId, order.id) >= MAX_RECEIPT_READS) return { reply: texts.receiptUnderReview(order.payment_code), handover: true }

  const seen = await read({ shopId, imageUrl })
  if (seen && !seen.isReceipt) {
    await fraudRepo.record(shopId, { provider: 'messenger', externalId: inboundMid, level: 'LOW', rule: 'not_a_receipt', reason: 'Ảnh không phải giao dịch chuyển tiền.', metadata: { orderId: order.id } })
    return { reply: texts.notAReceipt(order.payment_code), handover: false }
  }
  const shop = await shopRepo.findForPayment(shopId)
  const outcome = await openCase(shopId, order, assessReceipt(seen, { order, accountNumber: shop?.bank_account_number }), inboundMid, seen)
  if (outcome.paid) {
    const reply = statusReply(outcome.paid)
    return reply && { reply, handover: false }
  }
  return { reply: texts.receiptUnderReview(order.payment_code), handover: true }
}
