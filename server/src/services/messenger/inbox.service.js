import * as conversationRepo from '../../repositories/messenger/conversation.repository.js'
import * as outbox from '../../repositories/messenger/messengerOutbox.repository.js'
import { notFound } from '../../errors/index.js'
import { deliveryFailureMessage } from './graph.client.js'

export async function getConversations(shopId) {
  const rows = await conversationRepo.listInbox(shopId)
  return rows.map((row) => ({
    id: row.id, customerName: row.customer_name, aiPaused: row.ai_paused,
    lastMessage: row.last_message, updatedAt: row.updated_at, pendingDrafts: row.pending_drafts,
  }))
}

export async function getMessages(shopId, conversationId) {
  if (!await conversationRepo.findById(shopId, conversationId)) {
    throw notFound('Không tìm thấy hội thoại.')
  }
  const rows = await outbox.listTimeline(shopId, conversationId)
  return rows.map((row) => ({
    id: row.id, role: row.role, content: row.content ?? '', createdAt: row.created_at,
    source: row.source, status: row.status, failureReason: row.failure_reason,
    failureMessage: deliveryFailureMessage(row.failure_reason), canRetry: row.can_retry,
  }))
}
