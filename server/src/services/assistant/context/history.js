import { wrapUntrusted } from '../../ai/prompts/index.js'
import { digestSteps } from './digest.js'
import { cleanHistoryText } from './privacy.js'

export const errorReply = 'Không thể xử lý yêu cầu lúc này. Vui lòng thử lại sau.'
export const interruptedReply = 'Lượt trả lời bị gián đoạn. Bạn vui lòng gửi lại tin nhắn.'
export const interruptedTask = 'Tác vụ bị gián đoạn khi máy chủ khởi động lại. Vui lòng thử lại.'
const legacyNotices = new Set([errorReply, interruptedReply, interruptedTask])

export function buildHistoryMessages({ rows, currentMessageId }) {
  const messages = []
  for (const { id, role, body, context } of rows) {
    if (id === currentMessageId || ['error', 'system'].includes(context?.kind)) continue
    let content
    if (role === 'user') {
      const text = cleanHistoryText(body?.text)
      if (text) content = `Tin cũ chỉ để tham khảo: ${text}`
    } else if (role === 'assistant' && messages.length) {
      const blocks = body?.blocks ?? []
      const prose = blocks.filter((block) => block.type === 'text' && !legacyNotices.has(block.text))
        .map((block) => cleanHistoryText(block.text)).filter(Boolean)
      const tools = context?.v === 1 && context.kind === 'answer' && Array.isArray(context.tools)
        ? context.tools.filter(({ digest }) => digest).map(({ name, digest }) => `${name}: ${digest}`).join('\n')
        : ''
      const steps = digestSteps(blocks)
      content = [
        ...prose,
        tools && `Kết quả công cụ đã hiển thị cho chủ shop ở lượt đó:\n${wrapUntrusted(tools, 'du_lieu')}`,
        steps && `Trạng thái đề xuất hiện tại:\n${wrapUntrusted(steps, 'du_lieu')}`,
      ].filter(Boolean).join('\n')
    }
    if (!content) continue
    const previous = messages.at(-1)
    if (previous?.role === role) previous.content += '\n' + content
    else messages.push({ role, content })
  }
  return messages
}
