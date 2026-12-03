// Every message of the ordering flow is built here from server data. The model writes none of
// them, so no amount, account number or order status can come from the model.
import { PAYMENT_WINDOW_MINUTES } from '../../lib/payment.js'

const vnd = (value) => `${Number(value).toLocaleString('vi-VN')} ₫`
const clip = (text, max = 60) => (Array.from(text).length > max ? `${Array.from(text).slice(0, max - 1).join('')}…` : text)
const deadline = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit',
})

const lineText = (line) => {
  const options = [line.size && `size ${line.size}`, line.color && `màu ${line.color}`].filter(Boolean).join(', ')
  return `- ${clip(line.name)}${options ? ` (${options})` : ''}: ${line.quantity} × ${vnd(line.unitPrice)}`
}

const amounts = (quote) => [
  `Tiền hàng: ${vnd(quote.subtotal)}`,
  `Phí giao hàng giả lập: ${vnd(quote.shippingFee)}`,
  `Tổng cộng: ${vnd(quote.total)}`,
]

const missingLabels = {
  items: 'sản phẩm và số lượng', name: 'tên người nhận', phone: 'số điện thoại', address: 'địa chỉ giao hàng',
  province: 'tỉnh, thành phố nhận hàng (ví dụ: TP. Hồ Chí Minh, Hà Nội, Đà Nẵng)',
}

export const askMissing = (fields) => `Để báo giá, bạn cho shop xin ${fields.map((field) => missingLabels[field]).join(', ')} nhé.`

export const confirmProvince = (province) => `Để tính phí giao hàng, shop hỏi lại: bạn nhận hàng ở ${province} đúng không? Bạn trả lời "Đúng", hoặc cho shop tên tỉnh, thành phố khác.`

export const chooseProvince = (provinces) => `Địa danh bạn nhắn có ở nhiều nơi. Bạn nhận hàng ở tỉnh, thành phố nào: ${provinces.join(', ')}?`

const orderedAt = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit' })

/** Names the order and its date, so an earlier payment is not taken for a new transfer. */
export function paymentReceived({ payment_code: code, created_at: createdAt, status, shipping_address: address }) {
  const confirmed = `Ngân hàng đã xác nhận thanh toán cho đơn ${code} đặt ngày ${orderedAt.format(new Date(createdAt))}.`
  if (status !== 'PAID') return `${confirmed} Cảm ơn bạn.`
  return `${confirmed} Shop sẽ xử lý đơn${address ? ` và giao đến ${clip(address, 200)}` : ''}. Bạn để ý điện thoại để nhận hàng nhé. Cảm ơn bạn.`
}

export const askReceipt = (paymentCode) => `Shop chưa nhận được thông báo tiền về từ ngân hàng cho đơn ${paymentCode}. Bạn gửi giúp shop ảnh chụp màn hình giao dịch chuyển khoản để shop kiểm tra nhé.`

export const notAReceipt = (paymentCode) => `Ảnh này chưa phải ảnh giao dịch chuyển khoản. Bạn gửi giúp shop ảnh chụp màn hình giao dịch của đơn ${paymentCode} nhé.`

export const receiptUnderReview = (paymentCode) => `Shop đã nhận ảnh của bạn. Ngân hàng chưa báo tiền về nên chủ shop sẽ kiểm tra đơn ${paymentCode} rồi phản hồi bạn.`

export const pictureUnderReview = 'Shop đã nhận ảnh của bạn. Chủ shop sẽ kiểm tra rồi phản hồi bạn.'

export const askOption = (name, label, options) => `${clip(name)} có ${label}: ${options.join(', ')}. Bạn chọn ${label} nào?`

export const shortStock = (name, stock) => stock > 0
  ? `${clip(name)} chỉ còn ${stock} sản phẩm. Bạn muốn lấy mấy cái?`
  : `${clip(name)} đã hết hàng. Bạn chọn giúp shop sản phẩm khác nhé.`

export const awaitingOrder = (paymentCode) => `Bạn đang có đơn ${paymentCode} chờ thanh toán. Bạn nhắn "gửi lại mã QR" nếu cần, hoặc chờ đơn hết hạn rồi đặt đơn mới nhé.`

/** The summary the customer must receive before an order can be made. */
export function quoteText(quote) {
  return [
    'Shop gửi bạn thông tin đơn để kiểm tra:',
    ...quote.items.map(lineText),
    ...amounts(quote),
    `Người nhận: ${clip(quote.recipientName)}, ${quote.recipientPhone}`,
    `Địa chỉ: ${clip(quote.recipientAddress, 200)}, ${quote.province}`,
    'Bạn nhắn "Đồng ý" để đặt đơn, hoặc cho shop biết cần sửa gì nhé.',
  ].join('\n')
}

export const NO_AWAITING_ORDER = 'Hiện bạn không còn đơn nào chờ thanh toán. Bạn muốn đặt lại thì cho shop biết sản phẩm nhé.'

export function paymentText({ quote, paymentCode, expiresAt, bankCode, accountNumber, accountName, resent = false }) {
  return [
    ...(resent ? ['Shop gửi lại thông tin chuyển khoản mới nhất. Bạn bỏ qua mã QR cũ nhé.'] : []),
    `Mã đơn của bạn: ${paymentCode}`,
    ...amounts(quote),
    `Ngân hàng: ${bankCode}`,
    `Số tài khoản: ${accountNumber}`,
    ...(accountName ? [`Chủ tài khoản: ${accountName}`] : []),
    `Nội dung chuyển khoản: ${paymentCode}`,
    `Vui lòng thanh toán trước ${deadline.format(expiresAt)} (${PAYMENT_WINDOW_MINUTES} phút kể từ khi tạo đơn). Shop gửi mã QR ngay sau tin này.`,
  ].join('\n')
}

export const qrCaption = (paymentCode) => `[Ảnh mã QR thanh toán đơn ${paymentCode}]`
