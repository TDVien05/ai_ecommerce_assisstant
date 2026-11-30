import * as messageRepo from '../../repositories/messenger/message.repository.js'
import * as outbox from '../../repositories/messenger/messengerOutbox.repository.js'
import * as shopRepo from '../../repositories/shop/shop.repository.js'
import { runToolLoop, loadPrompt, wrapUntrusted, isAiUnavailable } from '../ai/index.js'
import { sendAutomaticBotDraft, sendingPage } from './send.service.js'
import { botDedupeKey, MAX_MESSENGER_TEXT_LENGTH, stageBotDraft } from './draft.service.js'
import { botTools } from './tools/bot.tools.js'
import { logger } from '../../lib/logger.js'
import { requestProactiveScan } from '../assistant/proactive.service.js'

const HISTORY_LIMIT = 20

export function toChatMessages(rows) {
  return rows
    .filter((row) => row.role === 'user' || row.role === 'assistant')
    .filter((row) => typeof row.content === 'string' && row.content.trim())
    .map((row) => ({
      role: row.role,
      content: row.role === 'assistant' ? row.content : wrapUntrusted(row.content, 'tin_nhan_khach'),
    }))
}

export function buildBotMessages({ shopName, history }) {
  return [
    { role: 'system', content: loadPrompt('bot', { shop_name: shopName }) },
    ...toChatMessages(history),
  ]
}

export const FALLBACK_REPLY = 'Shop đang bận một chút, bạn chờ shop kiểm tra rồi trả lời ngay nhé.'
export const HANDOVER_DRAFT = 'Shop đã nhận được tin nhắn của bạn. Chủ shop sẽ kiểm tra và phản hồi.'

export async function draftForPausedConversation({ shopId, conversationId, pageId, inboundMid }) {
  const result = await stageBotDraft({ shopId, conversationId, pageId, inboundMid, content: HANDOVER_DRAFT, allowPaused: true })
  if (result.drafted) requestProactiveScan(shopId, { force: true })
  return result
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
  const messages = buildBotMessages({ shopName: shop.name, history })

  let content
  let model
  try {
    const result = await runAi({ role: 'bot', messages, tools: botTools, ctx: { shopId, psid, conversationId } })
    content = String(result.text ?? '').replaceAll('\0', '').trim()
    if (typeof result.text === 'string' && content === result.text.trim()) model = result
    reservation?.commit()
  } catch (error) {
    reservation?.refund()
    if (isAiUnavailable(error)) {
      logger.warn({ shopId, reason: error.reason }, 'bot AI unavailable, drafting fallback')
    } else {
      logger.error({ shopId, code: error.code }, 'bot turn failed')
    }
    content = FALLBACK_REPLY
  }

  if (!content && model?.toolCalls?.some((call) => call.name === 'handover_to_human' && call.ok)) content = HANDOVER_DRAFT
  if (!content) return { drafted: false, reason: 'empty_reply' }
  const draft = await stageBotDraft({
    shopId, conversationId, inboundMid, pageId: shop.fb_page_id,
    content: Array.from(content).slice(0, MAX_MESSENGER_TEXT_LENGTH).join(''),
    allowPaused: true,
  })
  if (!draft.drafted) return draft
  const delivery = model && await sendAutomaticBotDraft(shopId, { draft: draft.draft, inboundMid, model })
  requestProactiveScan(shopId, { force: true })
  return delivery ? { ...draft, draft: { ...draft.draft, status: delivery.status, source: delivery.source }, delivery } : draft
}
