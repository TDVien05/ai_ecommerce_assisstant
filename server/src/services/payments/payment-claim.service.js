// A customer says they have paid. The answer comes from the order in the database, never from the
// model or from a picture: confirmed when the bank has reported the money, otherwise a request for
// the transfer screenshot. Every picture a customer sends is checked, and a transfer screenshot
// opens a fraud case for the owner.
import * as orderRepo from '../../repositories/orders/order.repository.js'
import * as customerRepo from '../../repositories/messenger/customer.repository.js'
import * as shopRepo from '../../repositories/shop/shop.repository.js'
import * as fraudRepo from '../../repositories/payments/fraudCheck.repository.js'
import { withTransaction } from '../../repositories/database.js'
import { alertId, createAlert, publishAlert } from '../alerts/alerts.service.js'
import { assessReceipt, readReceipt } from './receipt.service.js'
import { imageUrlOf } from './receipt-image.js'
import * as texts from '../messenger/order-messages.js'
import { normalizeProductText } from '../../lib/productText.js'

/** Pictures read for one conversation in a day, so a customer cannot spend the shop's AI budget on photos. */
const MAX_PICTURE_READS = 5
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

/** `order` is the unpaid order the picture is about, or null when no order is waiting for money. */
async function openCase({ shopId, conversationId, order, assessment, inboundMid, reading }) {
  const eventKey = order ? `receipt:${order.id}` : `receipt:chat:${conversationId}`
  const subject = order ? `chuyển khoản đơn ${order.payment_code}` : 'ảnh chuyển khoản không có đơn chờ tiền'
  const result = await withTransaction(async (db) => {
    if (order) {
      // The bank's webhook may have arrived while the picture was being read.
      const current = await orderRepo.findOrder(shopId, order.payment_code, db, true)
      if (!UNPAID.has(current?.status)) return { paid: current }
    }
    await fraudRepo.record(shopId, {
      provider: 'messenger', externalId: inboundMid, level: assessment.level === 'high' ? 'HIGH' : 'MEDIUM',
      rule: 'transfer_receipt', reason: assessment.reasons.join(' ').slice(0, 1000),
      metadata: { orderId: order?.id, conversationId, alertId: alertId(shopId, eventKey), reading },
    }, db)
    const raised = await createAlert(shopId, {
      eventKey, level: assessment.level, orderId: order?.id ?? null,
      title: `${assessment.level === 'high' ? 'Nghi lừa đảo: kiểm tra' : 'Kiểm tra'} ${subject}`,
      reasons: assessment.reasons,
    }, { client: db, reopen: true })
    // The order carries the level of its case, which a cleaner picture does not lower while it is open.
    if (order) await orderRepo.setRiskLevel(shopId, order.id, raised.alert.level === 'high' ? 'HIGH' : 'MEDIUM', db)
    return raised
  })
  publishAlert(shopId, result.events)
  return result
}

/**
 * The customer was expected to send a receipt when the server asked for one, or when they say they
 * have paid in the messages still waiting for an answer.
 */
function expectsReceipt(history, order) {
  const asked = texts.askReceipt(order.payment_code)
  if (history.some((row) => row.role === 'assistant' && row.content === asked)) return true
  return claimsPayment(history)
}

/** Whether the customer says they have paid in the messages still waiting for an answer. */
function claimsPayment(history) {
  const answered = history.findLastIndex((row) => row.role === 'assistant')
  return history.slice(answered + 1).some((row) => row.role === 'user' && isPaymentClaim(row.content))
}

/** A picture is asked for again only when the customer was expected to send a receipt. */
async function answerPicture({ shopId, psid, conversationId, history, inboundMid, imageUrl, read }) {
  const order = await latestOrder(shopId, psid)
  const unpaid = order && UNPAID.has(order.status) ? order : null
  const overLimit = await fraudRepo.countPictureReads(shopId, conversationId) >= MAX_PICTURE_READS
  const seen = overLimit ? null : await read({ shopId, imageUrl })
  if (seen && !seen.isReceipt) {
    await fraudRepo.record(shopId, { provider: 'messenger', externalId: inboundMid, level: 'LOW', rule: 'not_a_receipt', reason: 'Ảnh không phải giao dịch chuyển tiền.', metadata: { orderId: unpaid?.id, conversationId } })
    return unpaid && expectsReceipt(history, unpaid) ? { reply: texts.notAReceipt(unpaid.payment_code), handover: false } : null
  }
  // A sticker or a file that cannot be read matters only when money is waited for or claimed.
  if (!seen && !unpaid && !claimsPayment(history)) return null
  const shop = await shopRepo.findForPayment(shopId)
  const compare = (target) => assessReceipt(seen, { order: target, accountNumber: shop?.bank_account_number })
  // The screenshot of a payment the bank already reported, with nothing wrong in it.
  if (seen && PAID.has(order?.status) && compare(order).level === 'mid') return { reply: statusReply(order), handover: false }
  const outcome = await openCase({ shopId, conversationId, order: unpaid, assessment: compare(unpaid), inboundMid, reading: seen })
  if (outcome.paid) {
    const reply = statusReply(outcome.paid)
    return reply && { reply, handover: false }
  }
  return { reply: unpaid ? texts.receiptUnderReview(unpaid.payment_code) : texts.pictureUnderReview, handover: true }
}

/**
 * Answer a turn about a payment, or null to leave it to the usual bot.
 * @returns {Promise<{ reply: string, handover: boolean } | null>}
 */
export async function answerPaymentTurn({ shopId, psid, conversationId, history, inboundMid, read = readReceipt }) {
  const latest = history.findLast((row) => row.role === 'user')
  // The picture is the one this turn was started for, even when a later message is already stored.
  const current = history.find((row) => row.mid === inboundMid) ?? latest
  const imageUrl = imageUrlOf(current?.content)
  if (imageUrl) return answerPicture({ shopId, psid, conversationId, history, inboundMid, imageUrl, read })
  if (!isPaymentClaim(latest?.content)) return null
  const reply = statusReply(await latestOrder(shopId, psid))
  return reply && { reply, handover: false }
}
