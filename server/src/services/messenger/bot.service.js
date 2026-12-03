import * as messageRepo from '../../repositories/messenger/message.repository.js'
import * as outbox from '../../repositories/messenger/messengerOutbox.repository.js'
import * as shopRepo from '../../repositories/shop/shop.repository.js'
import { runToolLoop, loadPrompt, wrapUntrusted, isAiUnavailable } from '../ai/index.js'
import { sendAutomaticBotDraft, sendOrderFlowDraft, sendOrderMessages, sendingPage } from './send.service.js'
import { env } from '../../config/env.js'
import { askedProvinceQuestion, openQuoteMessage, orderMessageKeys, quoteOrder } from '../orders/order-request.service.js'
import { describeOrderState } from '../orders/order-state.service.js'
import { createOrderTool, orderTools } from './tools/order.tools.js'
import { isOrderAgreement, isPlainYes } from './order-agreement.js'
import { looksLikeOrderMessage, maskOldAmounts, QUOTE_PLACEHOLDER } from './model-text.js'
import { adviceHoldReason } from './auto-reply-policy.js'
import * as gate from './gate.service.js'
import { extractPaymentCode } from '../../lib/payment.js'
import { botDedupeKey, MAX_MESSENGER_TEXT_LENGTH, stageBotDraft } from './draft.service.js'
import { botTools } from './tools/bot.tools.js'
import { logger } from '../../lib/logger.js'
import { requestProactiveScan } from '../assistant/proactive.service.js'

const HISTORY_LIMIT = 20
const UNVERIFIED_REASONS = new Set(['unverified_amount', 'stock_claim', 'price_placeholder'])
const VERIFY_FACTS = '# Lưu ý của máy chủ cho lượt này\nCâu trả lời vừa rồi bị bỏ vì giá hoặc tồn kho chưa khớp kết quả công cụ. Gọi `search_products` ngay, rồi chỉ nêu tên, `priceText` và tình trạng hàng đúng như kết quả. Không dùng giá trong tin cũ.'

const accountDetails = /số tài khoản|chủ tài khoản|ngân hàng\s*:|nội dung chuyển khoản|(?<!\p{L})stk(?!\p{L})/iu
const accountNumberNearBank = (text) => /tài khoản|ngân hàng|chuyển/iu.test(text) && /\d{6,}/u.test(text.replace(/(?<=\d)[ .-]+(?=\d)/g, ''))

/**
 * A sent message keeps the account that was current then. The shop may have changed it since, so the
 * model must not read it, or it will repeat it to the customer.
 */
function withoutAccountDetails(content) {
  const text = content.normalize('NFC')
  if (!accountDetails.test(text) && !accountNumberNearBank(text)) return content
  const code = extractPaymentCode(text)
  return `[Shop đã gửi thông tin chuyển khoản${code ? ` của đơn ${code}` : ''}. Chi tiết đã được lược bỏ vì có thể đã đổi.]`
}

/**
 * Old quotes and prices are replaced too, so the model has none to copy; the order state and the
 * product tools carry the facts.
 */
function forModel(content) {
  const withoutAccount = withoutAccountDetails(content)
  if (withoutAccount === content && looksLikeOrderMessage(content)) return QUOTE_PLACEHOLDER
  return maskOldAmounts(withoutAccount)
}

export function toChatMessages(rows) {
  return rows
    .filter((row) => row.role === 'user' || row.role === 'assistant')
    .filter((row) => typeof row.content === 'string' && row.content.trim())
    .map((row) => ({
      role: row.role,
      content: row.role === 'assistant' ? forModel(row.content) : wrapUntrusted(row.content, 'tin_nhan_khach'),
    }))
}

const NO_ORDERING_RULE = 'Nếu khách muốn đặt hàng, ghi nhận sản phẩm và số lượng họ muốn để chủ shop kiểm tra. Không tạo đơn, yêu cầu chuyển tiền, cung cấp mã QR hoặc nói rằng đã tạo đơn hay gửi mã. Không nói đã chuyển thông tin cho chủ shop nếu chưa gọi công cụ chuyển hội thoại.'
const ORDERING_RULE = 'Không bao giờ tự viết báo giá, bản tóm tắt đơn hay câu mời khách nhắn "Đồng ý": chỉ `quote_order` làm được việc đó. Khi khách muốn mua, tìm sản phẩm rồi gọi `quote_order`, kể cả khi còn thiếu thông tin. Chỉ gọi `create_order` khi khách đã nhận báo giá và tin mới nhất đồng ý đặt. Máy chủ tự soạn tin báo giá, tin thanh toán và mã QR: không tự viết số tiền, số tài khoản hay mã đơn, và không nói đã tạo đơn. Khách hỏi lại thông tin chuyển khoản, số tài khoản hay mã QR thì gọi `resend_payment_info`, không trả lời bằng nội dung tin cũ.'

export function buildBotMessages({ shopName, history, ordering = false, orderState = null }) {
  const prompt = loadPrompt('bot', { shop_name: shopName, order_rule: ordering ? ORDERING_RULE : NO_ORDERING_RULE })
  return [
    { role: 'system', content: orderState ? `${prompt}\n\n${orderState}` : prompt },
    ...toChatMessages(history),
  ]
}

export const FALLBACK_REPLY = 'Shop đang bận một chút, bạn chờ shop kiểm tra rồi trả lời ngay nhé.'
const HANDOVER_DRAFT = 'Shop đã nhận được tin nhắn của bạn. Chủ shop sẽ kiểm tra và phản hồi.'
const NO_OWN_QUOTE = '# Lưu ý của máy chủ cho lượt này\nCâu trả lời vừa rồi bị bỏ vì bạn tự viết báo giá hoặc tóm tắt đơn. Nếu khách muốn đặt hàng, hãy gọi `quote_order` ngay. Nếu không, trả lời mà không nêu tổng tiền, phí giao hàng hay mời khách nhắn "Đồng ý".'

/**
 * Replies the server understands without the model, because they answer its own question:
 * a plain agreement to the open quote, or a plain "đúng" to the province it asked about. Both count
 * only when that question is the last thing the customer received. False leaves the turn to the model.
 */
async function answeredWithoutModel({ shopId, conversationId, inboundMid, history, turn }) {
  const latest = history.findLast((row) => row.role === 'user')?.content
  const lastSent = history.findLast((row) => row.role === 'assistant')?.content
  if (!lastSent || !(isOrderAgreement(latest) || isPlainYes(latest))) return false
  const context = { shopId, conversationId, inboundMid, turn }
  try {
    if (isOrderAgreement(latest) && await openQuoteMessage(shopId, conversationId) === lastSent) {
      await createOrderTool.run({}, context)
      return Boolean(turn.order)
    }
    const asked = isPlainYes(latest) ? await askedProvinceQuestion(shopId, conversationId) : null
    if (asked?.message !== lastSent) return false
    const outcome = await quoteOrder(context, { items: [] }, { confirmedProvince: asked.province })
    // A reply or a basket problem is the server's to send; a handover is left to the model's turn.
    if (!outcome.reply) return false
    turn.order = outcome
    return true
  } catch (error) {
    if (!['CONFLICT', 'PRODUCT_NOT_FOUND'].includes(error.code)) throw error
    return false
  }
}

/** Prepare a single owner-reviewable draft. Only sent messages appear in the bot history. */
export async function answerCustomer({
  shopId, psid, conversationId, inboundMid,
  reservation = null, runAi = runToolLoop, canSend = sendingPage,
}) {
  const shop = await shopRepo.findById(shopId)
  if (!shop) {
    reservation?.refund()
    return { drafted: false, reason: 'shop_not_found' }
  }
  if (await outbox.findByDedupeKey(shopId, botDedupeKey(shopId, inboundMid))) {
    reservation?.refund()
    return { drafted: false, reason: 'duplicate' }
  }

  try {
    await canSend(shopId)
  } catch (error) {
    reservation?.refund()
    logger.warn({ shopId, code: error.code }, 'bot skipped before calling AI')
    return { drafted: false, reason: 'cannot_send' }
  }

  const history = await messageRepo.listByConversation(shopId, conversationId, { limit: HISTORY_LIMIT })
  const ordering = env.MESSENGER_AUTO_ORDER_ENABLED
  const orderState = ordering ? await describeOrderState(shopId, conversationId) : null
  const messages = buildBotMessages({ shopName: shop.name, history, ordering, orderState })
  // The ordering tools leave their result here, so it holds even if the model fails afterwards.
  const turn = {}

  let content
  let model
  let handover = false
  let holdReason = null
  try {
    if (ordering && await answeredWithoutModel({ shopId, conversationId, inboundMid, history, turn })) {
      // No model call was made, so the turn does not use the daily allowance.
      reservation?.refund()
      content = ''
    } else {
      const ask = async (chat) => {
        const result = await runAi({
          role: 'bot', messages: chat, tools: ordering ? [...botTools, ...orderTools] : botTools,
          ctx: { shopId, psid, conversationId, inboundMid, turn },
        })
        content = String(result.text ?? '').replaceAll('\0', '').trim()
        handover = handover || Boolean(result.toolCalls?.some((call) => call.name === 'handover_to_human' && call.ok))
        model = typeof result.text === 'string' && content === result.text.trim() ? result : undefined
      }
      // A quote the model wrote itself must never become a draft the owner could send.
      const wroteOwnQuote = () => !turn.order && looksLikeOrderMessage(content)
      const askAgain = (note) => ask([{ ...messages[0], content: `${messages[0].content}\n\n${note}` }, ...messages.slice(1)])
      // A price or stock claim this turn's tools do not support.
      const unverified = () => model && !turn.order && UNVERIFIED_REASONS.has(adviceHoldReason({
        content, toolCalls: (model.toolCalls ?? []).filter((call) => call.ok), allowMoney: true,
      }))
      await ask(messages)
      if (ordering && !handover && wroteOwnQuote()) {
        logger.warn({ shopId, conversationId }, 'bot wrote its own order message, asking again')
        await askAgain(NO_OWN_QUOTE)
      } else if (!handover && unverified()) {
        logger.warn({ shopId, conversationId }, 'bot stated an unverified price or stock, asking again')
        await askAgain(VERIFY_FACTS)
      }
      if (ordering && wroteOwnQuote()) {
        logger.warn({ shopId, conversationId }, 'bot wrote its own order message, handing over to the owner')
        await gate.pauseConversation(shopId, conversationId)
        handover = true
        holdReason = 'MODEL_ORDER_TEXT'
        content = HANDOVER_DRAFT
        model = undefined
      }
      reservation?.commit()
    }
  } catch (error) {
    reservation?.refund()
    if (isAiUnavailable(error)) {
      logger.warn({ shopId, reason: error.reason }, 'bot AI unavailable, drafting fallback')
    } else {
      logger.error({ shopId, code: error.code }, 'bot turn failed')
    }
    content = FALLBACK_REPLY
    // The fallback is not the model's answer, whatever an earlier round of this turn returned.
    model = undefined
  }

  const order = turn.order
  // The order exists or waits for the owner: the model's text is dropped. In the waiting case the
  // customer is told nothing.
  if (order?.payment || order?.pending || order?.resend) {
    const keys = order.payment ? orderMessageKeys(order.payment) : order.resend
    const deliveries = keys ? await sendOrderMessages(shopId, keys) : []
    const reason = order.payment ? 'order_created' : order.resend ? 'payment_resent' : 'order_pending'
    return { drafted: false, reason, deliveries }
  }
  if (order?.handover) {
    handover = true
    content = HANDOVER_DRAFT
  } else if (order?.reply) {
    content = order.reply
  }
  if (!content && handover) content = HANDOVER_DRAFT
  if (!content) return { drafted: false, reason: 'empty_reply' }
  const draft = await stageBotDraft({
    shopId, conversationId, inboundMid, pageId: shop.fb_page_id,
    content: Array.from(content).slice(0, MAX_MESSENGER_TEXT_LENGTH).join(''),
    handover, holdReason,
  })
  if (!draft.drafted) return draft
  let delivery = null
  if (!handover && order?.reply) delivery = await sendOrderFlowDraft(shopId, { draft: draft.draft, inboundMid })
  else if (!handover && model) delivery = await sendAutomaticBotDraft(shopId, { draft: draft.draft, inboundMid, model })
  requestProactiveScan(shopId, { force: true })
  return delivery ? { ...draft, draft: { ...draft.draft, status: delivery.status, source: delivery.source }, delivery } : draft
}
