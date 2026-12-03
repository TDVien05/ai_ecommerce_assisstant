// Care after a completed order. The server writes every message the customer receives; the model
// only sorts the customer's answer so the owner knows which ones need them.
import { z } from 'zod'
import { chat, loadPrompt, wrapUntrusted } from '../ai/index.js'
import * as care from '../../repositories/messenger/careFollowup.repository.js'
import * as conversations from '../../repositories/messenger/conversation.repository.js'
import * as messages from '../../repositories/messenger/message.repository.js'
import * as outbox from '../../repositories/messenger/messengerOutbox.repository.js'
import { findOpenStatus as openQuoteStatus } from '../../repositories/orders/orderRequest.repository.js'
import { withTransaction } from '../../repositories/database.js'
import { sendCareMessage, sendingPage } from './send.service.js'
import { pauseConversation, reserveBotRun } from './gate.service.js'
import { publishMessengerChange } from './inbox-events.js'
import { requestProactiveScan } from '../assistant/proactive.service.js'
import { env } from '../../config/env.js'
import { appError, notFound } from '../../errors/index.js'
import { logger } from '../../lib/logger.js'

/** The question waits until the conversation has been quiet this long. */
export const CARE_QUIET_MS = 2 * 60 * 1000
const CLASSIFY_TIMEOUT_MS = 20_000

export const careQuestion = (paymentCode) => `Chào bạn, shop hỏi thăm về đơn ${paymentCode}. Bạn đã nhận được hàng chưa, sản phẩm có ổn không? Có gì chưa vừa ý bạn cứ nhắn shop nhé.`
export const CARE_THANKS = 'Shop cảm ơn bạn đã phản hồi. Cần hỗ trợ gì bạn cứ nhắn shop nhé.'
export const CARE_ISSUE_ACK = 'Shop đã ghi nhận phản hồi của bạn. Chủ shop sẽ liên hệ lại với bạn.'

const reading = z.object({
  outcome: z.enum(['ok', 'issue', 'other', 'unclear']),
  summary: z.string().trim().min(1).max(300).nullable().catch(null),
})
const attachment = /^\[(?:image|video|audio|file|sticker|attachment|fallback|location|template)\]/

function changed(shopId, conversationId) {
  publishMessengerChange(shopId, conversationId, 'care')
  requestProactiveScan(shopId, { force: true })
}

export async function setCareEnabled(shopId, conversationId, enabled, role) {
  if (role === 'STAFF') throw appError('FORBIDDEN', 'Chỉ chủ cửa hàng bật tắt chăm sóc khách hàng.')
  const conversation = await withTransaction(async (db) => {
    const row = await conversations.setCareEnabled(shopId, conversationId, enabled, db)
    if (row && !enabled) await care.cancelUnsentForConversation(shopId, conversationId, db)
    return row
  })
  if (conversation) changed(shopId, conversationId)
  return conversation
}

export async function markCareSeen(shopId, conversationId) {
  if (!await conversations.findById(shopId, conversationId)) throw notFound('Không tìm thấy hội thoại.')
  await care.markSeen(shopId, conversationId)
  changed(shopId, conversationId)
}

/** Decide what to do with one queued question. Returns the key of a message to send, if any. */
async function prepare({ shop_id: shopId, conversation_id: conversationId, id }, now) {
  return withTransaction(async (db) => {
    const conversation = await conversations.lockById(shopId, conversationId, db)
    const row = await care.lockById(shopId, id, db)
    if (!conversation || !row || !['PENDING', 'WAITING'].includes(row.status)) return null
    if (!conversation.care_enabled || row.order_status !== 'COMPLETED' || row.expired) {
      await care.markCancelled(shopId, id, row.expired ? 'EXPIRED' : null, db)
      return { key: null }
    }
    // The owner is told once per reason; the row then waits quietly.
    const wait = async (reason) => {
      if (row.status === 'WAITING' && row.failure_reason === reason) {
        await care.touch(shopId, id, db)
        return null
      }
      await care.markWaiting(shopId, id, reason, db)
      return { key: null }
    }
    if (!env.MESSENGER_AUTO_SEND_ENABLED) return wait('AUTO_SEND_OFF')
    let pageId
    try {
      ({ pageId } = await sendingPage(shopId, db))
    } catch (error) {
      if (error.code !== 'MESSENGER_NOT_CONFIGURED') throw error
      return wait('NOT_CONFIGURED')
    }
    const latest = await messages.latestMessengerInbound(shopId, conversationId, pageId, db)
    if (!latest?.within_window) return wait('WINDOW_CLOSED')
    // Never talk over a conversation in progress: the question would become the last message and
    // take the customer's next one, for example the "Đồng ý" that answers an open quote.
    const [last] = await messages.listByConversation(shopId, conversationId, { limit: 1 }, db)
    if (last?.role === 'user' || await outbox.hasUnsentReply(shopId, conversationId, db)
      || await openQuoteStatus(shopId, conversationId, db)) return wait('CONVERSATION_BUSY')
    // One open question at a time, a short pause after the last message of either side.
    if (now - new Date(last?.created_at ?? latest.created_at) < CARE_QUIET_MS || await care.findAsked(shopId, conversationId, db)) {
      await care.touch(shopId, id, db)
      return null
    }
    const question = careQuestion(row.payment_code)
    const key = `care:${shopId}:${row.order_id}`
    await outbox.createCareMessage(shopId, { conversationId, pageId, content: question, dedupeKey: key }, db)
    await care.markAsked(shopId, id, question, db)
    // Several completed orders of one customer are covered by this one question.
    await care.cancelUnsentForConversation(shopId, conversationId, db)
    return { key }
  })
}

/** Background sweep: ask the questions whose customer can be messaged now. */
export async function sendDueCareMessages({ now = new Date(), limit = 100 } = {}) {
  let sent = 0
  for (const candidate of await care.listAllUnsent(limit)) {
    const { shop_id: shopId, conversation_id: conversationId, id } = candidate
    try {
      const step = await prepare(candidate, now)
      if (!step) continue
      if (step.key) {
        const delivery = await sendCareMessage(shopId, step.key)
        if (delivery?.status === 'SENT') sent += 1
        else await care.markFailed(shopId, id, delivery?.failureReason ?? delivery?.status ?? 'SEND_FAILED')
      }
      changed(shopId, conversationId)
    } catch (error) {
      logger.error({ code: error.code, shopId, followupId: id }, 'care follow-up failed')
    }
  }
  return { sent }
}

async function classify(shopId, text, complete) {
  const unclear = { outcome: 'unclear', summary: null }
  if (attachment.test(text)) return unclear
  let reservation
  try {
    reservation = reserveBotRun(shopId)
    const { message } = await complete({
      role: 'classify',
      messages: [{ role: 'system', content: loadPrompt('care') }, { role: 'user', content: wrapUntrusted(text) }],
      temperature: 0,
      maxTokens: 2000,
      maxRetries: 0,
      signal: AbortSignal.timeout(CLASSIFY_TIMEOUT_MS),
      ctx: { shopId },
    })
    reservation.commit()
    const body = String(message?.content ?? '')
    const parsed = reading.safeParse(JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1)))
    return parsed.success ? parsed.data : unclear
  } catch (error) {
    reservation?.refund()
    logger.warn({ shopId, code: error.code }, 'could not sort a care reply')
    return unclear
  }
}

async function acknowledge(shopId, followup, content) {
  if (!env.MESSENGER_AUTO_SEND_ENABLED) return
  const key = `care-reply:${shopId}:${followup.id}`
  const { pageId } = await sendingPage(shopId)
  await outbox.createCareMessage(shopId, { conversationId: followup.conversation_id, pageId, content, dedupeKey: key })
  await sendCareMessage(shopId, key)
}

/**
 * Take a customer message as the answer to an open care question. Only a message that follows the
 * question counts. False leaves the message to the normal bot flow.
 */
export async function handleCareReply({ shopId, conversationId, text, complete = chat }) {
  const followup = await care.findAsked(shopId, conversationId)
  if (!followup) return false
  const history = await messages.listByConversation(shopId, conversationId, { limit: 20 })
  if (history.findLast((row) => row.role === 'assistant')?.content !== followup.question) return false

  const { outcome, summary } = await classify(shopId, text, complete)
  if (outcome === 'other') return false
  const saved = await care.markReplied(shopId, followup.id, {
    outcome: outcome.toUpperCase(), replyText: Array.from(text).slice(0, 2000).join(''), summary,
  })
  if (!saved) return false
  // A problem, or an answer the server cannot read, is the owner's: the bot must not improvise.
  if (outcome !== 'ok') await pauseConversation(shopId, conversationId)
  try {
    if (outcome !== 'unclear') await acknowledge(shopId, followup, outcome === 'ok' ? CARE_THANKS : CARE_ISSUE_ACK)
  } catch (error) {
    logger.warn({ shopId, code: error.code }, 'could not acknowledge a care reply')
  }
  changed(shopId, conversationId)
  return true
}
