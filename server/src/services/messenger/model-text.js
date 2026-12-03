// What the model must never write or read back: quotes and payment instructions. Only the server
// builds them (order-messages.js), so a model-written one carries amounts nobody checked.

/** An amount of money as written in a message, e.g. "150.000 ₫", "150k" or "1.200.000". */
export const moneyToken = /(?<![\p{L}\d.,])\d+(?:[.,]\d+)*\s*(?:₫|(?:vnđ|vnd|đồng|nghìn|ngàn|triệu|tr|đ|k)(?![\p{L}\d]))|(?<![\p{L}\d.,])\d{1,3}(?:[.,]\d{3})+(?![\p{L}\d])/giu

export const PRICE_PLACEHOLDER = '[giá cũ, cần tra lại]'

/** Amounts in an old message may be wrong or out of date, so the model must look them up again. */
export const maskOldAmounts = (text) => text.normalize('NFC').replace(moneyToken, PRICE_PLACEHOLDER)

/** True when the model copied a masked amount into its reply. */
export const hasPricePlaceholder = (text) => /\[\s*giá cũ/iu.test(text.normalize('NFC'))

const plainText = (text) => String(text ?? '').normalize('NFC').replace(/[*_`]+/g, '')

const placeholder = /\[Shop đã gửi (?:báo giá|thông tin chuyển khoản)/iu
// Asking the customer to answer "Đồng ý" is how the server's quote asks for an order.
const confirmInvite = /(?<!\p{L})(?:nhắn|trả lời|reply|gõ|bấm|chọn)(?!\p{L})[^.\n]{0,25}?["'“”‘’]?\s*đồng ý(?!\p{L})/iu
const markers = [
  /tổng (?:cộng|tiền|đơn)\s*:/iu, /tiền hàng\s*:/iu, /phí (?:giao hàng|ship|vận chuyển)[^:\n]{0,20}:/iu,
  /người nhận\s*:/iu, /địa chỉ(?: giao hàng| nhận hàng)?\s*:/iu, /báo giá[^:\n]{0,30}:/iu, /mã đơn[^:\n]{0,20}:/iu,
]
const orderAmount = /(?:tổng (?:cộng|đơn)|phí (?:giao hàng|ship|vận chuyển))[^.\n]{0,30}?\d[\d.,]*\s*(?:₫|đồng|vnđ|đ|k|nghìn)(?!\p{L})/iu
/** The one total the bot may state itself, checked against the order by auto-reply-policy.js. */
const orderTotalTemplate = /^Tổng tiền đơn của bạn là [\d.]+ ₫\.$/u

/** True when a text reads like a quote or an order summary. */
export function looksLikeOrderMessage(content) {
  const text = plainText(content)
  if (orderTotalTemplate.test(text.trim())) return false
  return placeholder.test(text) || confirmInvite.test(text) || orderAmount.test(text)
    || markers.filter((marker) => marker.test(text)).length >= 2
}

export const QUOTE_PLACEHOLDER = '[Shop đã gửi báo giá. Chi tiết nằm trong trạng thái đơn.]'
