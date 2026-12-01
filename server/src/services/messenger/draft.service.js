import * as conversations from '../../repositories/messenger/conversation.repository.js'
import * as messages from '../../repositories/messenger/message.repository.js'
import * as outbox from '../../repositories/messenger/messengerOutbox.repository.js'
import { withTransaction } from '../../repositories/database.js'
import { publishMessengerChange } from './inbox-events.js'

export const MAX_MESSENGER_TEXT_LENGTH = 2000

export function botDedupeKey(shopId, inboundMid) {
  return `bot:${shopId}:${inboundMid}`
}

export async function stageBotDraft({ shopId, conversationId, pageId, inboundMid, content, handover = false, holdReason = null }) {
  const dedupeKey = botDedupeKey(shopId, inboundMid)
  const result = await withTransaction(async (db) => {
    const conversation = await conversations.lockById(shopId, conversationId, db)
    if (!conversation || (conversation.ai_paused && !handover)) return { drafted: false, reason: 'ai_paused' }
    const existing = await outbox.findByDedupeKey(shopId, dedupeKey, db)
    if (existing) return { drafted: false, reason: 'duplicate' }

    const latest = await messages.latestMessengerInbound(shopId, conversationId, pageId, db)
    // A slower AI completion must never replace a draft for a more recent customer message.
    if (!inboundMid || latest?.mid !== inboundMid) return { drafted: false, reason: 'stale_inbound' }
    await outbox.supersedeDraft(shopId, conversationId, db)
    const draft = await outbox.createBotDraft(shopId, { conversationId, pageId, content, dedupeKey, holdReason }, db)
    return { drafted: true, draft }
  })
  if (result.drafted) publishMessengerChange(shopId, conversationId, 'draft')
  return result
}
