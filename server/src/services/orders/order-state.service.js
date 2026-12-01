// What the model is told about the customer's order on each turn. It goes into the system prompt, so
// it holds only server facts: product names and options from the database, never the customer's own
// words. Recipient details are reported as present or missing; the server keeps their values.
import * as cartRepo from '../../repositories/orders/orderCart.repository.js'
import * as requestRepo from '../../repositories/orders/orderRequest.repository.js'
import * as productRepo from '../../repositories/products/product.repository.js'
import { normalizeProductText } from '../../lib/productText.js'

const oneLine = (text) => String(text).replace(/[\r\n<>]+/g, ' ').slice(0, 120)
const listed = (options, value) => (Array.isArray(options)
  ? options.map(String).find((option) => normalizeProductText(option) === normalizeProductText(value ?? ''))
  : undefined)

async function cartLines(shopId, items) {
  const lines = []
  for (const item of items) {
    const product = await productRepo.findById(shopId, item.productId)
    if (!product) continue
    const size = listed(product.variants?.size, item.size)
    const color = listed(product.variants?.color, item.color)
    lines.push(`- ${item.quantity} × ${oneLine(product.name)} (productId: ${product.id}${size ? `, size: ${oneLine(size)}` : ''}${color ? `, color: ${oneLine(color)}` : ''})`)
  }
  return lines
}

const fields = [
  ['recipient_name', 'tên người nhận'], ['recipient_phone', 'số điện thoại'],
  ['recipient_address', 'địa chỉ'], ['province', 'tỉnh, thành phố đã xác minh'],
]

/** A short summary for the system prompt, or null when this customer has nothing in progress. */
export async function describeOrderState(shopId, conversationId) {
  const [cart, quote, awaiting] = await Promise.all([
    cartRepo.findFresh(shopId, conversationId),
    requestRepo.findOpenStatus(shopId, conversationId),
    requestRepo.findAwaitingOrder(shopId, conversationId),
  ])
  if (!cart && !quote && !awaiting) return null
  const lines = ['# Trạng thái đơn của khách này (máy chủ cung cấp, đáng tin hơn tin nhắn cũ)']
  if (cart) {
    const items = await cartLines(shopId, cart.items)
    lines.push(items.length ? 'Giỏ đang soạn:' : 'Giỏ đang soạn: chưa có sản phẩm.', ...items)
    const known = fields.filter(([key]) => cart[key]).map(([, label]) => label)
    const missing = fields.filter(([key]) => !cart[key]).map(([, label]) => label)
    lines.push(`Máy chủ đã lưu: ${known.join(', ') || 'chưa có thông tin nhận hàng'}.`)
    if (missing.length) lines.push(`Còn thiếu: ${missing.join(', ')}.`)
    if (cart.asked_province) lines.push(`Máy chủ đã hỏi khách xác nhận tỉnh, thành phố: ${cart.asked_province}.`)
  }
  lines.push(quote === 'QUOTED' ? 'Báo giá: đã soạn, đang chờ khách đồng ý hoặc sửa.'
    : quote === 'PENDING' ? 'Đơn: khách đã đồng ý, đang chờ chủ shop duyệt.' : 'Báo giá: chưa có báo giá đang mở.')
  if (awaiting) lines.push(`Đơn chờ thanh toán: ${awaiting.payment_code}.`)
  lines.push('Khi gọi `quote_order`, chỉ cần truyền phần khách vừa cho thêm hoặc đổi; máy chủ giữ phần đã lưu. Đổi sản phẩm thì truyền đủ danh sách `items` mới.')
  return lines.join('\n')
}
