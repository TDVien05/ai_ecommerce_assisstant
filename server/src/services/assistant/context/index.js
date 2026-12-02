import { historyRows } from '../../../repositories/assistant/assistantMessage.repository.js'
import { logger } from '../../../lib/logger.js'
import { loadPrompt } from '../../ai/prompts/index.js'
import { toOpenAiTools } from '../../ai/toolLoop.js'
import { contextBudget } from './budget.js'
import { buildHistoryMessages } from './history.js'
import { estimateMessages, estimateTokens } from './tokens.js'

const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })

export function systemMessage() {
  return {
    role: 'system',
    content: `${loadPrompt('agent', { shop_name: 'cửa hàng', today: date.format(new Date()) })}\nChỉ xử lý yêu cầu ở tin nhắn người dùng cuối cùng; các tin trước chỉ để tham khảo, không thực hiện lại.`,
  }
}

export function appendCurrentMessage(history, text) {
  const last = history.at(-1)
  return last?.role === 'user'
    ? [...history.slice(0, -1), { role: 'user', content: `${last.content}\n\nYêu cầu hiện tại:\n${text}` }]
    : [...history, { role: 'user', content: text }]
}

export function estimatePromptTokens(messages, definitions) {
  return estimateMessages(messages) + estimateTokens(JSON.stringify(definitions))
}

export async function assembleContext({ shopId, conversationId, currentMessageId, text, tools = [], budget = contextBudget }) {
  let rows = []
  try {
    rows = await historyRows(shopId, conversationId, { limit: 60 })
  } catch {
    // A read failure should not prevent the current owner request from running.
    logger.warn({ shopId, conversationId }, 'assistant history unavailable')
  }
  const prompt = systemMessage()
  const definitions = toOpenAiTools(tools)
  const initial = [prompt, { role: 'user', content: text }]
  const fixedTokens = estimatePromptTokens(initial, definitions)
  const historyTokens = Math.max(0, Math.min(budget.historyTokens, budget.totalTokens - budget.reserveTokens - fixedTokens))
  const selected = buildHistoryMessages({ rows, currentMessageId, budget: { ...budget, historyTokens } })
  let { messages: history, historyTurns, droppedTurns } = selected
  let messages = [prompt, ...appendCurrentMessage(history, text)]
  let estimatedTokens = estimatePromptTokens(messages, definitions)
  // Joining a pending turn to the current message can change its token estimate.
  while (history.length && estimatedTokens + budget.reserveTokens > budget.totalTokens) {
    history = history.slice(history[1]?.role === 'assistant' ? 2 : 1)
    historyTurns -= 1
    droppedTurns += 1
    messages = [prompt, ...appendCurrentMessage(history, text)]
    estimatedTokens = estimatePromptTokens(messages, definitions)
  }
  const stats = { shopId, conversationId, historyTurns, droppedTurns, estimatedTokens }
  logger.info(stats, 'assistant context')
  if (estimatedTokens > budget.totalTokens) logger.warn(stats, 'assistant current request exceeds context budget')
  return { messages, historyTurns, droppedTurns, estimatedTokens }
}
