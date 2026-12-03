import * as conversationRepo from '../../repositories/messenger/conversation.repository.js'
import * as outbox from '../../repositories/messenger/messengerOutbox.repository.js'
import { notFound } from '../../errors/index.js'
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
  return {
    hasMore,
    items: rows.map((row) => ({
      id: row.id, role: row.role, content: row.content ?? '', createdAt: row.created_at,
      imageUrl: row.image_url ?? null,
      source: row.source, status: row.status, failureReason: row.failure_reason,
      failureMessage: deliveryFailureMessage(row.failure_reason), canRetry: row.can_retry,
    })),
  }
}
