import * as conversationRepo from '../../repositories/messenger/conversation.repository.js'
import * as outbox from '../../repositories/messenger/messengerOutbox.repository.js'
import * as careRepo from '../../repositories/messenger/careFollowup.repository.js'
import * as agentRuns from '../../repositories/agent/agentRun.repository.js'
import { withTransaction } from '../../repositories/database.js'
import { appError, notFound } from '../../errors/index.js'
import { publishMessengerChange } from './inbox-events.js'
import { requestProactiveScan } from '../assistant/proactive.service.js'
import { invalidateSnapshot } from '../assistant/context/snapshot.service.js'
import { deliveryFailureMessage } from './graph.client.js'
import { reportProfileImageError, scheduleProfileRefresh } from './profile.service.js'

export async function getConversations(shopId, { refreshProfiles } = {}) {
  const rows = await conversationRepo.listInbox(shopId)
  if (refreshProfiles) {
    for (const row of rows.filter((row) => row.profile_due).slice(0, 4)) {
      scheduleProfileRefresh(shopId, row.id)
    }
  }
  return rows.map((row) => ({
    id: row.id, customerName: row.customer_name, aiPaused: row.ai_paused,
    careEnabled: row.care_enabled, careReports: row.care_reports,
    avatarUrl: row.avatar_url, avatarVersion: row.avatar_version,
    lastInboundId: row.last_inbound_id,
    lastMessage: row.last_message, updatedAt: row.updated_at, pendingDrafts: row.pending_drafts, pendingOrders: row.pending_orders,
  }))
}

export { reportProfileImageError }

export async function getMessages(shopId, conversationId, { limit = 20 } = {}) {
  if (!await conversationRepo.findById(shopId, conversationId)) {
    throw notFound('Không tìm thấy hội thoại.')
  }
  // One extra row tells whether older history exists; drafts are always kept.
  const rows = await outbox.listTimeline(shopId, conversationId, { limit: limit + 1 })
  const hasMore = rows.length > limit
  const extra = rows.findIndex((row) => row.status !== 'DRAFT')
  if (hasMore && extra >= 0) rows.splice(extra, 1)
  const followup = await careRepo.latestForConversation(shopId, conversationId)
  return {
    hasMore,
    care: followup && {
      orderCode: followup.payment_code, status: followup.status, outcome: followup.outcome,
      summary: followup.summary, replyText: followup.reply_text, reason: followup.failure_reason,
      unseen: followup.unseen,
    },
    items: rows.map((row) => ({
      id: row.id, role: row.role, content: row.content ?? '', createdAt: row.created_at,
      imageUrl: row.image_url ?? null,
      source: row.source, status: row.status, failureReason: row.failure_reason,
      failureMessage: deliveryFailureMessage(row.failure_reason), canRetry: row.can_retry,
    })),
  }
}

/** Remove a conversation from this system. Orders, customers and the ledger stay; Facebook keeps its copy. */
export async function deleteConversation(shopId, conversationId) {
  await withTransaction(async (db) => {
    if (!await conversationRepo.lockById(shopId, conversationId, db)) throw notFound('Không tìm thấy hội thoại.')
    if (await outbox.hasSendInFlight(shopId, conversationId, db)) {
      throw appError('CONFLICT', 'Đang có tin gửi dở. Bạn thử xóa lại sau ít phút.')
    }
    await agentRuns.detachConversation(shopId, conversationId, db)
    await conversationRepo.remove(shopId, conversationId, db)
  })
  invalidateSnapshot(shopId)
  publishMessengerChange(shopId, conversationId, 'deleted')
  requestProactiveScan(shopId, { force: true })
}
