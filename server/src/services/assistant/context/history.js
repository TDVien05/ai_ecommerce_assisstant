import { wrapUntrusted } from '../../ai/prompts/index.js'
import { digestSteps } from './digest.js'
import { cleanHistoryText } from './privacy.js'
import { estimateMessages, estimateTokens, truncateToTokens } from './tokens.js'

export const errorReply = 'Không thể xử lý yêu cầu lúc này. Vui lòng thử lại sau.'
export const interruptedReply = 'Lượt trả lời bị gián đoạn. Bạn vui lòng gửi lại tin nhắn.'
export const interruptedTask = 'Tác vụ bị gián đoạn khi máy chủ khởi động lại. Vui lòng thử lại.'
const legacyNotices = new Set([errorReply, interruptedReply, interruptedTask])
const toolHeading = 'Kết quả công cụ đã hiển thị cho chủ shop ở lượt đó:'
const stepHeading = 'Trạng thái đề xuất hiện tại:'
const reference = /\b(?:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|DH[A-Z0-9]{3,12})\b/gi

function collectTurns(rows, currentMessageId) {
  const turns = []
  for (const { id, role, body, context, seq } of rows) {
    if (id === currentMessageId || ['error', 'system'].includes(context?.kind)) continue
    const last = turns.at(-1)
    if (role === 'user') {
      const text = cleanHistoryText(body?.text)
      if (!text) continue
      const line = `Tin cũ chỉ để tham khảo: ${text}`
      if (last && !last.replies.length) last.users.push(line)
      else turns.push({ users: [line], replies: [], firstSeq: seq })
    } else if (role === 'assistant' && last) {
      const blocks = body?.blocks ?? []
      const prose = blocks.filter((block) => block.type === 'text' && !legacyNotices.has(block.text))
        .map((block) => cleanHistoryText(block.text)).filter(Boolean).join('\n')
      const tools = context?.v === 1 && context.kind === 'answer' && Array.isArray(context.tools)
        ? context.tools.filter(({ digest }) => digest)
        : []
      const steps = digestSteps(blocks)
      if (prose || tools.length || steps) last.replies.push({ prose, tools, steps })
    }
  }
  return turns
}

function compactDigest(digest) {
  const headline = digest.split('\n', 1)[0]
  const ids = [...new Set(digest.match(reference) ?? [])].slice(0, 3)
  const extra = ids.filter((id) => !headline.includes(id))
  return [headline, extra.length && `Mã: ${extra.join(', ')}`].filter(Boolean).join(' · ')
}

function replyContent(replies, detail, limit) {
  const prose = replies.map((reply) => reply.prose).filter(Boolean).join('\n')
  const fallback = 'Phản hồi trước đã được rút gọn.'
  if (detail === 'text') return truncateToTokens(prose || fallback, limit)
  const tools = replies.flatMap((reply) => reply.tools).map(({ name, digest }) =>
    `${name}: ${detail === 'full' ? digest : compactDigest(digest)}`).join('\n')
  const steps = replies.map((reply) => reply.steps).filter(Boolean).join('\n')
  const content = [
    prose,
    tools && `${toolHeading}\n${wrapUntrusted(tools)}`,
    steps && `${stepHeading}\n${wrapUntrusted(steps)}`,
  ].filter(Boolean).join('\n')
  if (estimateTokens(content) <= limit) return content

  // Cut the text inside a fresh wrapper so a truncated digest never leaves its data tag open.
  const data = [tools && `${toolHeading}\n${tools}`, steps && `${stepHeading}\n${steps}`].filter(Boolean).join('\n')
  const proseReserve = prose ? Math.floor(limit / 3) : 0
  const shortened = truncateToTokens(data, limit - proseReserve - estimateTokens(wrapUntrusted('')) - 2)
  if (shortened) {
    const wrapped = wrapUntrusted(shortened)
    const keepProse = truncateToTokens(prose, limit - estimateTokens(wrapped) - 2)
    const combined = [keepProse, wrapped].filter(Boolean).join('\n')
    if (estimateTokens(combined) <= limit) return combined
    if (estimateTokens(wrapped) <= limit) return wrapped
  }
  return truncateToTokens(prose || fallback, limit)
}

function renderTurn(turn, detail, limit) {
  const messages = [{ role: 'user', content: truncateToTokens(turn.users.join('\n'), limit) }]
  if (turn.replies.length) messages.push({ role: 'assistant', content: replyContent(turn.replies, detail, limit) })
  return messages
}

export function buildHistoryMessages({ rows, currentMessageId, budget }) {
  const turns = collectTurns(rows, currentMessageId)
  if (!budget) {
    const messages = turns.flatMap((turn) => renderTurn(turn, 'full', Infinity))
    return { messages, historyTurns: turns.length, droppedTurns: 0, estimatedTokens: estimateMessages(messages), firstSeq: turns[0]?.firstSeq }
  }
  const cap = budget?.messageTokens ?? Infinity
  const max = budget?.historyTokens ?? Infinity
  let messages = []
  let retained = 0
  for (let start = turns.length - 1; start >= 0; start -= 1) {
    const candidate = turns.slice(start).flatMap((turn, offset) => {
      const age = turns.length - 1 - start - offset
      const detail = age < 2 ? 'full' : offset === 0 ? 'text' : 'compact'
      return renderTurn(turn, detail, cap)
    })
    if (estimateMessages(candidate) > max) {
      if (retained || !max) break
      const roles = candidate.length
      const shortCap = Math.min(cap, Math.floor(max / roles) - 4)
      if (shortCap <= 4) break
      messages = renderTurn(turns[start], 'text', shortCap)
      retained = 1
      break
    }
    messages = candidate
    retained += 1
  }
  return { messages, historyTurns: retained, droppedTurns: turns.length - retained, estimatedTokens: estimateMessages(messages), firstSeq: retained ? turns.at(-retained).firstSeq : undefined }
}
