import * as shopRepo from '../../repositories/shop/shop.repository.js'
import * as outbox from '../../repositories/messenger/messengerOutbox.repository.js'
import * as messages from '../../repositories/messenger/message.repository.js'
import * as conversations from '../../repositories/messenger/conversation.repository.js'
import { withTransaction } from '../../repositories/database.js'
import { deliveryFailureMessage, sendImage, sendText } from './graph.client.js'
import { connectedPage } from './connection.service.js'
import { appError, forbidden, notFound } from '../../errors/index.js'
import { logger } from '../../lib/logger.js'
import { requestProactiveScan } from '../assistant/proactive.service.js'
import { env } from '../../config/env.js'
import { canSetReplyMode } from './reply-mode.service.js'
import { AUTO_REPLY_LIMITS, automaticReplyHoldReason } from './auto-reply-policy.js'
import { publishMessengerChange } from './inbox-events.js'
import { hasPricePlaceholder } from './model-text.js'

export async function sendingPage(shopId, db) {
  const shop = await shopRepo.findByIdWithToken(shopId, db)
  const page = connectedPage(shop)
  if (!page && shop?.fb_page_id && shop.fb_page_token && !shop.is_demo) {
    throw appError('MESSENGER_NOT_CONFIGURED', 'Mã truy cập của Trang không dùng được. Hãy nhập lại trong Cấu hình Facebook.')
  }
  if (!page) throw appError('MESSENGER_NOT_CONFIGURED')
  return { ...page, encryptedToken: shop.fb_page_token }
}

function view(row) {
  return {
    id: row.id, conversationId: row.conversation_id, content: row.content, source: row.source,
    status: row.status, approvedBy: row.approved_by, approvedAt: row.approved_at,
    metaMessageId: row.meta_message_id, failureReason: row.failure_reason,
    failureMessage: deliveryFailureMessage(row.failure_reason), sentAt: row.sent_at,
    createdAt: row.created_at, updatedAt: row.updated_at,
  }
}

async function findDraft(shopId, id, db) {
  const row = await outbox.lockById(shopId, id, db)
  if (!row) throw notFound('Không tìm thấy nháp Messenger.')
  return row
}

async function expireIfClosed(shopId, row, db) {
  const latest = await messages.latestMessengerInbound(shopId, row.conversation_id, row.page_id, db)
  if (latest?.within_window) return null
  return outbox.transition(shopId, row.id, {
    from: row.status, to: 'EXPIRED', failureReason: 'WINDOW_CLOSED',
  }, db)
}

export async function rejectDraft(shopId, id) {
  const rejected = await withTransaction(async (db) => {
    const row = await findDraft(shopId, id, db)
    if (row.status !== 'DRAFT') return view(row)
    return view(await outbox.transition(shopId, id, { from: 'DRAFT', to: 'REJECTED' }, db))
  })
  if (rejected.status === 'REJECTED') {
    publishMessengerChange(shopId, rejected.conversationId, 'delivery')
    requestProactiveScan(shopId, { force: true })
  }
  return rejected
}

/** The mask put over an old price is for the model only; a customer must never receive it. */
function assertNoPricePlaceholder(content) {
  if (hasPricePlaceholder(content ?? '')) throw appError('PRICE_PLACEHOLDER_LEFT')
}

export async function approveDraft(shopId, id, { ownerId, content }) {
  const approved = await withTransaction(async (db) => {
    const row = await findDraft(shopId, id, db)
    if (row.status !== 'DRAFT') return row
    const expired = await expireIfClosed(shopId, row, db)
    if (expired) return expired
    assertNoPricePlaceholder(content ?? row.content)
    const updated = await outbox.approve(shopId, id, { ownerId, content }, db)
    if (!updated) throw forbidden()
    return updated
  })
  if (approved.status === 'APPROVED' || approved.status === 'EXPIRED') requestProactiveScan(shopId, { force: true })
  return sendApproved(shopId, approved)
}

export async function sendOwnerMessage({ shopId, userId }, conversationId, { requestId, content }) {
  assertNoPricePlaceholder(content)
  const approved = await withTransaction(async (db) => {
    if (!await conversations.lockById(shopId, conversationId, db)) {
      throw notFound('Không tìm thấy hội thoại.')
    }
    const key = `owner:${shopId}:${conversationId}:${requestId}`
    const existing = await outbox.findByDedupeKey(shopId, key, db)
    if (existing) {
      if (existing.content !== content) throw appError('CONFLICT', 'Lượt gửi đã dùng nội dung khác.')
      return existing
    }
    const { pageId } = await sendingPage(shopId, db)
    const row = await outbox.createApproved(shopId, {
      ownerId: userId, conversationId, pageId, content, dedupeKey: key, source: 'owner',
    }, db)
    if (!row) throw forbidden()
    return row
  })
  return sendApproved(shopId, approved)
}

export async function retryFailedMessage({ shopId, userId }, id) {
  const approved = await withTransaction(async (db) => {
    const failed = await findDraft(shopId, id, db)
    if (failed.status !== 'FAILED') throw appError('CONFLICT', 'Chỉ thử lại được tin đã gửi lỗi.')
    const key = `retry:${shopId}:${id}`
    const existing = await outbox.findByDedupeKey(shopId, key, db)
    if (existing) return existing
    const { pageId } = await sendingPage(shopId, db)
    if (pageId !== failed.page_id) throw appError('CONFLICT', 'Trang Facebook đã thay đổi. Bạn mở đúng hội thoại để gửi tin mới.')
    const row = await outbox.createApproved(shopId, {
      ownerId: userId, conversationId: failed.conversation_id, pageId: failed.page_id,
      content: failed.content, imageUrl: failed.image_url, dedupeKey: key, source: 'owner',
    }, db)
    if (!row) throw forbidden()
    return row
  })
  return sendApproved(shopId, approved)
}

const assistantKey = (shopId, stepId) => `assistant:${shopId}:${stepId}`

export async function queueAssistantMessage({ shopId, userId, stepId }, { conversationId, text }, db) {
  if (!await conversations.lockById(shopId, conversationId, db)) {
    throw notFound('Không tìm thấy hội thoại.')
  }
  const { pageId } = await sendingPage(shopId, db)
  const row = await outbox.createApproved(shopId, {
    ownerId: userId, conversationId, pageId, content: text, dedupeKey: assistantKey(shopId, stepId), source: 'assistant',
  }, db)
  if (!row) throw forbidden()
  return row.id
}

export async function sendAssistantMessage(shopId, stepId) {
  const row = await outbox.findByDedupeKey(shopId, assistantKey(shopId, stepId))
  if (!row) throw notFound('Không tìm thấy tin đã duyệt.')
  return sendApproved(shopId, row)
}

export async function sendAutomaticBotDraft(shopId, { draft, inboundMid, model }) {
  if (!env.MESSENGER_AUTO_SEND_ENABLED) return null
  let claim
  try {
    claim = await withTransaction(async (db) => {
      // Serialize quota checks for a shop, including different conversations on separate processes.
      const shop = await shopRepo.findMessengerReplyMode(shopId, { lock: true }, db)
      if (!canSetReplyMode(shop) || !shop.messenger_auto_send || shop.fb_page_id !== draft.page_id) return null
      const conversation = await conversations.lockById(shopId, draft.conversation_id, db)
      if (!conversation || conversation.ai_paused) return null
      const row = await findDraft(shopId, draft.id, db)
      if (row.status !== 'DRAFT' || row.source !== 'bot') return null
      const latest = await messages.latestMessengerInbound(shopId, row.conversation_id, row.page_id, db)
      if (!latest?.within_window || latest.mid !== inboundMid) return null
      const held = await automaticReplyHoldReason({
        shopId, customerId: conversation.customer_id, incoming: latest.content, content: row.content,
        model, allowMoney: shop.messenger_auto_send_payment,
      }, db)
      if (held) {
        // The reason is a fixed label: it carries no message text and no customer data.
        logger.info({ shopId, draftId: row.id, reason: held }, 'automatic Messenger reply failed the content check')
        return null
      }
      const counts = await outbox.countDailyAutoAttempts(shopId, row.conversation_id, db)
      if (counts.shop_count >= AUTO_REPLY_LIMITS.shop || counts.conversation_count >= AUTO_REPLY_LIMITS.conversation) {
        logger.info({ shopId, draftId: row.id }, 'automatic Messenger reply reached the daily limit')
        return null
      }
      const claimed = await outbox.claimAutomaticDraft(shopId, row.id, db)
      return claimed && { row: claimed, recipient: row.psid }
    })
  } catch (error) {
    // The unverified draft stays pending for the owner when a check cannot finish.
    logger.warn({ shopId, code: error.code }, 'automatic Messenger reply left for approval')
    return null
  }
  if (!claim) return null
  publishMessengerChange(shopId, claim.row.conversation_id, 'delivery')
  return finishSend(shopId, claim)
}

/**
 * Send a quote or question of the ordering flow without the owner: when the shop makes orders
 * automatically, or when it auto-sends payment messages. The text was built by the server, so the
 * advice content check and its daily limits do not apply.
 */
export async function sendOrderFlowDraft(shopId, { draft, inboundMid }) {
  const claim = await withTransaction(async (db) => {
    const shop = await shopRepo.findMessengerReplyMode(shopId, { lock: true }, db)
    if (!canSetReplyMode(shop) || shop.fb_page_id !== draft.page_id) return null
    const automaticOrders = env.MESSENGER_AUTO_ORDER_ENABLED && shop.messenger_auto_order
    const automaticMoney = env.MESSENGER_AUTO_SEND_ENABLED && shop.messenger_auto_send && shop.messenger_auto_send_payment
    if (!automaticOrders && !automaticMoney) return null
    const conversation = await conversations.lockById(shopId, draft.conversation_id, db)
    if (!conversation || conversation.ai_paused) return null
    const row = await findDraft(shopId, draft.id, db)
    if (row.status !== 'DRAFT' || row.source !== 'bot') return null
    const latest = await messages.latestMessengerInbound(shopId, row.conversation_id, row.page_id, db)
    if (!latest?.within_window || latest.mid !== inboundMid) return null
    const claimed = await outbox.claimOrderDraft(shopId, row.id, db)
    return claimed && { row: claimed, recipient: row.psid }
  })
  if (!claim) return null
  publishMessengerChange(shopId, claim.row.conversation_id, 'delivery')
  return finishSend(shopId, claim)
}

/**
 * Send the queued payment messages in order. The QR waits until the transfer details are
 * confirmed sent; anything left unsent stays visible in the inbox for the owner.
 */
export async function sendOrderMessages(shopId, dedupeKeys) {
  const deliveries = []
  for (const key of dedupeKeys) {
    const row = await outbox.findByDedupeKey(shopId, key)
    if (!row) break
    const delivery = await sendApproved(shopId, row)
    deliveries.push(delivery)
    if (delivery.status !== 'SENT') break
  }
  if (deliveries.some((delivery) => delivery.status !== 'SENT')) requestProactiveScan(shopId, { force: true })
  return deliveries
}

/** Deliver a queued care message, inside the same 24-hour window as every other message. */
export async function sendCareMessage(shopId, dedupeKey) {
  const row = await outbox.findByDedupeKey(shopId, dedupeKey)
  return row ? sendApproved(shopId, row) : null
}

async function sendApproved(shopId, approved) {
  if (approved.status === 'APPROVED' || approved.status === 'EXPIRED') {
    publishMessengerChange(shopId, approved.conversation_id, 'delivery')
  }
  if (approved.status !== 'APPROVED' && approved.status !== 'SENDING') return view(approved)
  const id = approved.id

  // Claim in a new transaction after approval commits. A concurrent caller sees SENDING.
  const claim = await withTransaction(async (db) => {
    const row = await findDraft(shopId, id, db)
    if (row.status === 'SENDING' && row.send_stale) {
      const uncertain = await outbox.transition(shopId, id, {
        from: 'SENDING', to: 'UNKNOWN', failureReason: 'SEND_INTERRUPTED',
      }, db)
      return { row: uncertain, changed: true }
    }
    if (row.status !== 'APPROVED') return { row }
    const expired = await expireIfClosed(shopId, row, db)
    if (expired) return { row: expired, changed: true }
    const claimed = await outbox.transition(shopId, id, { from: 'APPROVED', to: 'SENDING' }, db)
    return { row: claimed, recipient: row.psid, changed: true }
  })
  if (claim.changed) publishMessengerChange(shopId, claim.row.conversation_id, 'delivery')
  if (claim.recipient === undefined) return view(claim.row)
  return finishSend(shopId, claim)
}

async function finishSend(shopId, claim) {
  const id = claim.row.id
  const { invalidToken, ...result } = await deliver(shopId, claim)
  let delivery
  try {
    delivery = await withTransaction(async (db) => {
      if (invalidToken) await shopRepo.invalidateMessengerToken(shopId, invalidToken, db)
      const saved = await outbox.transition(shopId, id, { from: 'SENDING', ...result }, db)
      if (!saved) return view(await findDraft(shopId, id, db))
      if (result.to === 'SENT') {
        const sent = await messages.create(shopId, {
          conversationId: saved.conversation_id, mid: result.metaId, role: 'assistant', content: saved.content,
        }, db)
        if (!sent) {
          const existing = await messages.findByMid(shopId, result.metaId, db)
          if (existing?.conversation_id !== saved.conversation_id || existing.role !== 'assistant') {
            throw new Error('Messenger message ID conflicts with the transcript')
          }
        }
      }
      return view(saved)
    })
  } catch (error) {
    // Never replay a send after losing its result. Log only metadata about the DB error.
    logger.error({ shopId, draftId: id, code: error.code }, 'could not store messenger delivery result')
    const uncertain = await outbox.transition(shopId, id, {
      from: 'SENDING', to: 'UNKNOWN', failureReason: 'SEND_RESULT_NOT_SAVED',
    })
    delivery = uncertain ? view(uncertain) : await withTransaction(async (db) => view(await findDraft(shopId, id, db)))
  }
  publishMessengerChange(shopId, delivery.conversationId, 'delivery')
  return delivery
}

async function deliver(shopId, { row, recipient }) {
  let page
  try {
    page = await sendingPage(shopId)
  } catch (error) {
    return { to: 'FAILED', failureReason: error.code === 'MESSENGER_NOT_CONFIGURED' ? 'NOT_CONFIGURED' : 'TOKEN_UNAVAILABLE' }
  }
  if (page.pageId !== row.page_id) return { to: 'FAILED', failureReason: 'PAGE_CHANGED' }
  const result = row.image_url
    ? await sendImage({ ...page, psid: recipient, imageUrl: row.image_url })
    : await sendText({ ...page, psid: recipient, text: row.content })
  if (/^META_190(?:\/|$)/.test(result.failureReason ?? '')) {
    return { ...result, invalidToken: { pageId: page.pageId, encryptedToken: page.encryptedToken } }
  }
  return result
}
