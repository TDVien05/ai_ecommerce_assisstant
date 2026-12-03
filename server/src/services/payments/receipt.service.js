// Reads a transfer screenshot with the vision model and compares it with the order. The model only
// transcribes; every comparison is made here. A picture never proves payment (docs/PAYMENT_ANTI_SCAM.md):
// the best possible result is still a case for the owner to check.
import { z } from 'zod'
import { chat, loadPrompt } from '../ai/index.js'
import { downloadImage } from './receipt-image.js'
import { logger } from '../../lib/logger.js'

const VISION_TIMEOUT_MS = 30000
/** A phone and a bank may disagree by a few minutes. */
const CLOCK_SLACK_MS = 10 * 60 * 1000

const text = z.string().trim().max(200).nullable().catch(null)
const reading = z.object({
  isReceipt: z.boolean(),
  successful: z.boolean().nullable().catch(null),
  amount: z.number().int().nonnegative().nullable().catch(null),
  receiverAccount: text,
  note: text,
  time: text,
  editSigns: z.array(z.string().trim().min(1).max(200)).max(5).catch([]),
})

const parseJson = (value) => {
  const body = String(value ?? '')
  try { return JSON.parse(body.slice(body.indexOf('{'), body.lastIndexOf('}') + 1)) } catch { return null }
}

/** What the picture shows, or null when it could not be fetched or read. */
export async function readReceipt({ shopId, imageUrl, complete = chat }) {
  const image = await downloadImage(imageUrl)
  if (!image) return null
  try {
    const { message } = await complete({
      role: 'vision',
      messages: [
        // Without today's date the model calls a recent receipt "from the future".
        { role: 'system', content: loadPrompt('receipt', { today: new Date().toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) }) },
        { role: 'user', content: [{ type: 'image_url', image_url: { url: image } }] },
      ],
      temperature: 0,
      // Reasoning models spend most of this before the JSON; too small a limit cuts the answer off.
      maxTokens: 6000,
      maxRetries: 0,
      signal: AbortSignal.timeout(VISION_TIMEOUT_MS),
      ctx: { shopId },
    })
    const parsed = reading.safeParse(parseJson(message?.content))
    return parsed.success ? parsed.data : null
  } catch (error) {
    logger.warn({ shopId, code: error.code }, 'could not read a transfer receipt')
    return null
  }
}

const alphanumeric = (value) => String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')

/** Banks often mask the middle of an account, so the visible digits must match both ends. */
function sameAccount(shown, expected) {
  const parts = String(shown ?? '').replace(/[\s.-]/g, '').split(/[*xX•·…]+/)
  const account = alphanumeric(expected)
  if (parts.length === 1) return alphanumeric(parts[0]) === account
  const [head, tail] = [alphanumeric(parts[0]), alphanumeric(parts.at(-1))]
  return head.length + tail.length >= 3 && account.startsWith(head) && account.endsWith(tail)
}

/**
 * Compare a reading with the order. Without an order only the picture itself can be checked.
 * @returns {{ level: 'mid' | 'high', reasons: string[] }}
 */
export function assessReceipt(seen, { order, accountNumber }) {
  if (!seen) return { level: 'mid', reasons: ['Không đọc được ảnh khách gửi. Bạn mở hội thoại để xem ảnh.'] }
  const problems = []
  if (seen.successful === false) problems.push('Ảnh không ghi giao dịch thành công.')
  if (seen.amount === null) problems.push('Không thấy rõ số tiền trên ảnh.')
  else if (order && seen.amount < Number(order.total)) problems.push('Số tiền trên ảnh thấp hơn tổng đơn.')
  if (!seen.receiverAccount) problems.push('Không thấy tài khoản nhận trên ảnh.')
  else if (!sameAccount(seen.receiverAccount, accountNumber)) problems.push('Tài khoản nhận trên ảnh không phải tài khoản của shop.')
  if (order && !alphanumeric(seen.note).includes(alphanumeric(order.payment_code))) problems.push('Nội dung chuyển khoản trên ảnh không có mã đơn.')
  // Receipts print Vietnam time.
  const at = /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(seen.time ?? '') ? Date.parse(`${seen.time.slice(0, 16)}:00+07:00`) : NaN
  if (order && at < new Date(order.created_at).getTime() - CLOCK_SLACK_MS) problems.push('Thời gian trên ảnh trước lúc tạo đơn.')
  problems.push(...seen.editSigns.map((sign) => `Dấu hiệu chỉnh sửa: ${sign}`))
  const unconfirmed = order
    ? 'Ngân hàng chưa báo tiền về. Chỉ giao hàng khi tiền đã vào tài khoản.'
    : 'Không có đơn nào đang chờ tiền để đối chiếu. Chỉ giao hàng khi tiền đã vào tài khoản.'
  return problems.length
    ? { level: 'high', reasons: [unconfirmed, ...problems].slice(0, 10) }
    : { level: 'mid', reasons: [unconfirmed, order ? 'Thông tin trên ảnh khớp với đơn, nhưng ảnh có thể bị làm giả.' : 'Ảnh có thể bị làm giả.'] }
}
