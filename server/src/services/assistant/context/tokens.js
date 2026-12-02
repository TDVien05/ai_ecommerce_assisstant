const truncationMarker = '…[đã rút gọn]…'

export function estimateTokens(text) {
  const ascii = /^[\x00-\x7f]*$/.test(text)
  return Math.ceil(ascii ? text.length / 3.5 : Array.from(text).length / 2.5) + 4
}

export function truncateToTokens(text, limit) {
  if (!text || limit <= 4) return ''
  if (estimateTokens(text) <= limit) return text
  const points = Array.from(text)
  const budget = Math.floor((limit - 4) * 2.5)
  if (budget <= truncationMarker.length) {
    return budget === 1 ? '…' : points.slice(0, budget - 1).join('') + '…'
  }
  const keep = budget - truncationMarker.length
  const head = Math.ceil(keep * 0.7)
  const tail = keep - head
  return points.slice(0, head).join('') + truncationMarker + (tail ? points.slice(-tail).join('') : '')
}

export function estimateMessages(messages) {
  return messages.reduce((count, { content }) => count + estimateTokens(content) + 4, 0)
}
