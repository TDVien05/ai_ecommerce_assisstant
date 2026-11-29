import * as shopRepo from '../../repositories/shop/shop.repository.js'
import * as outbox from '../../repositories/messenger/messengerOutbox.repository.js'
import * as messages from '../../repositories/messenger/message.repository.js'
import { withTransaction } from '../../repositories/database.js'
import { sendText } from './graph.client.js'
import { env } from '../../config/env.js'
import { appError, forbidden, notFound } from '../../errors/index.js'
import { logger } from '../../lib/logger.js'

export function resolveToken(shopToken, deploymentToken) {
  const token = shopToken || deploymentToken
  if (!token) throw appError('MESSENGER_NOT_CONFIGURED', 'Cửa hàng chưa có Page access token để gửi tin nhắn.')
  return token
}

export async function sendingPage(shopId) {
  const shop = await shopRepo.findByIdWithToken(shopId)
  if (!shop?.fb_page_id || shop.is_demo) throw appError('MESSENGER_NOT_CONFIGURED')
  return { pageId: shop.fb_page_id, token: resolveToken(shop.fb_page_token, env.FB_PAGE_ACCESS_TOKEN) }
}

function view(row) {
  return {
    id: row.id, conversationId: row.conversation_id, content: row.content, source: row.source,
    status: row.status, approvedBy: row.approved_by, approvedAt: row.approved_at,
    metaMessageId: row.meta_message_id, failureReason: row.failure_reason, sentAt: row.sent_at,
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
  return withTransaction(async (db) => {
    const row = await findDraft(shopId, id, db)
    if (row.status !== 'DRAFT') return view(row)
    return view(await outbox.transition(shopId, id, { from: 'DRAFT', to: 'REJECTED' }, db))
  })
}

export async function approveDraft(shopId, id, { ownerId, content }) {
  const approved = await withTransaction(async (db) => {
    const row = await findDraft(shopId, id, db)
    if (row.status !== 'DRAFT') return row
    const expired = await expireIfClosed(shopId, row, db)
    if (expired) return expired
    const updated = await outbox.approve(shopId, id, { ownerId, content }, db)
    if (!updated) throw forbidden()
    return updated
  })
  if (!['APPROVED', 'SENDING'].includes(approved.status)) return view(approved)

  // Claim in a new transaction after approval commits. A concurrent caller sees SENDING.
  const claim = await withTransaction(async (db) => {
    const row = await findDraft(shopId, id, db)
    if (row.status === 'SENDING' && row.send_stale) {
      const uncertain = await outbox.transition(shopId, id, {
        from: 'SENDING', to: 'UNKNOWN', failureReason: 'SEND_INTERRUPTED',
      }, db)
      return { row: uncertain }
    }
    if (row.status !== 'APPROVED') return { row }
    const expired = await expireIfClosed(shopId, row, db)
    if (expired) return { row: expired }
    const claimed = await outbox.transition(shopId, id, { from: 'APPROVED', to: 'SENDING' }, db)
    return { row: claimed, recipient: row.psid }
  })
  if (claim.recipient === undefined) return view(claim.row)

  const result = await deliver(shopId, claim)
  try {
    return await withTransaction(async (db) => {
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
    if (uncertain) return view(uncertain)
    return withTransaction(async (db) => view(await findDraft(shopId, id, db)))
  }
}

async function deliver(shopId, { row, recipient }) {
  let page
  try {
    page = await sendingPage(shopId)
  } catch (error) {
    return { to: 'FAILED', failureReason: error.code === 'MESSENGER_NOT_CONFIGURED' ? 'NOT_CONFIGURED' : 'TOKEN_UNAVAILABLE' }
  }
  if (page.pageId !== row.page_id) return { to: 'FAILED', failureReason: 'PAGE_CHANGED' }
  return sendText({ ...page, psid: recipient, text: row.content })
}
