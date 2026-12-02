import { historyRows } from '../../../repositories/assistant/assistantMessage.repository.js'
import { logger } from '../../../lib/logger.js'
import { loadPrompt, wrapUntrusted } from '../../ai/prompts/index.js'
import { toOpenAiTools } from '../../ai/toolLoop.js'
import { contextBudget } from './budget.js'
import { buildHistoryMessages } from './history.js'
import { estimateMessages, estimateTokens } from './tokens.js'
import { buildSnapshot, snapshotContent } from './snapshot.service.js'
import { loadForPrompt } from '../memory.service.js'
import { loadSummaryForPrompt } from '../summary.service.js'

const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })

export function systemMessage(shopName) {
  const name = shopName ? wrapUntrusted(shopName, 'ten_cua_hang') : 'cửa hàng'
  return {
    role: 'system',
    content: `${loadPrompt('agent', { shop_name: name, today: date.format(new Date()) })}\nChỉ xử lý yêu cầu ở tin nhắn người dùng cuối cùng; các tin trước chỉ để tham khảo, không thực hiện lại.`,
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

export async function assembleContext({ shopId, conversationId, currentMessageId, text, tools = [], budget = contextBudget, loadSnapshot = buildSnapshot }) {
  const [rows, snapshot, memory, summary] = await Promise.all([
    historyRows(shopId, conversationId, { limit: 60 }).catch(() => {
      logger.warn({ shopId, conversationId }, 'assistant history unavailable')
      return []
    }),
    loadSnapshot(shopId),
    loadForPrompt(shopId),
    loadSummaryForPrompt(shopId, conversationId),
  ])
  const prompt = [systemMessage(snapshot?.shopName)]
  const definitions = toOpenAiTools(tools)
  const current = { role: 'user', content: text }
  for (const content of [snapshot && snapshotContent(snapshot), memory]) {
    if (!content) continue
    const note = { role: 'system', content }
    if (estimatePromptTokens([...prompt, note, current], definitions) + budget.reserveTokens <= budget.totalTokens) prompt.push(note)
  }
  let historyRowsForPrompt = rows
  if (summary) {
    const note = { role: 'system', content: summary.content }
    if (estimatePromptTokens([...prompt, note, current], definitions) + budget.reserveTokens <= budget.totalTokens) {
      prompt.push(note)
      historyRowsForPrompt = rows.filter(({ seq }) => seq > summary.throughSeq)
    }
  }
  const initial = [...prompt, current]
  const fixedTokens = estimatePromptTokens(initial, definitions)
  const historyTokens = Math.max(0, Math.min(budget.historyTokens, budget.totalTokens - budget.reserveTokens - fixedTokens))
  const selected = buildHistoryMessages({ rows: historyRowsForPrompt, currentMessageId, budget: { ...budget, historyTokens } })
  let { messages: history, historyTurns, droppedTurns } = selected
  let messages = [...prompt, ...appendCurrentMessage(history, text)]
  let estimatedTokens = estimatePromptTokens(messages, definitions)
  // Joining a pending turn to the current message can change its token estimate.
  while (history.length && estimatedTokens + budget.reserveTokens > budget.totalTokens) {
    history = history.slice(history[1]?.role === 'assistant' ? 2 : 1)
    historyTurns -= 1
    droppedTurns += 1
    messages = [...prompt, ...appendCurrentMessage(history, text)]
    estimatedTokens = estimatePromptTokens(messages, definitions)
  }
  const stats = { shopId, conversationId, historyTurns, droppedTurns, estimatedTokens }
  logger.info(stats, 'assistant context')
  if (estimatedTokens > budget.totalTokens) logger.warn(stats, 'assistant current request exceeds context budget')
  return { messages, historyTurns, droppedTurns, estimatedTokens }
}
