// Ordering tools, offered to the bot only while MESSENGER_AUTO_ORDER_ENABLED is on.
// What the customer receives is decided by the server: a tool leaves its result on
// `ctx.turn.order`, and bot.service sends the server-built message instead of the model's text.
// No tool takes an amount, and none can mark an order as paid.
import { z } from 'zod'
import * as gate from '../gate.service.js'
import { confirmOrder, quoteOrder, resendPayment } from '../../orders/order-request.service.js'
import { logger } from '../../../lib/logger.js'

async function conclude(outcome, ctx) {
  if (ctx.turn) ctx.turn.order = outcome
  if (outcome.handover) {
    await gate.pauseConversation(ctx.shopId, ctx.conversationId)
    logger.info({ shopId: ctx.shopId, conversationId: ctx.conversationId, reason: outcome.handover }, 'ordering handed over to the owner')
    return { handover: true, note: 'Không đặt được đơn tự động. Đã chuyển hội thoại cho chủ shop.' }
  }
  return { ok: true, note: 'Máy chủ tự soạn tin cho khách. Không viết thêm nội dung về đơn hàng.' }
}

const optional = (max) => z.string().trim().min(1).max(max).optional()

export const quoteOrderTool = {
  name: 'quote_order',
  description:
    'Báo giá khi khách muốn mua. Truyền mã sản phẩm lấy từ công cụ tìm sản phẩm, số lượng, size, màu và ' +
    'thông tin nhận hàng khách đã cho. Máy chủ nhớ phần đã truyền ở lượt trước, nên chỉ cần truyền phần mới hoặc thay đổi; ' +
    'để `items` rỗng thì giữ giỏ đang soạn. Thiếu gì cứ bỏ trống, máy chủ sẽ hỏi khách. Chỉ điền tỉnh khi khách đã nói rõ. ' +
    'Máy chủ tính tiền và gửi bản báo giá cho khách.',
  schema: z.object({
    items: z.array(z.object({
      productId: z.string().uuid(),
      quantity: z.number().int().min(1).max(100),
      size: optional(20),
      color: optional(40),
    }).strict()).max(20).default([]),
    recipientName: optional(120),
    phone: optional(30),
    address: optional(300),
    province: optional(60),
  }).strict(),
  async run(input, ctx) {
    return conclude(await quoteOrder(ctx, input), ctx)
  },
}

export const createOrderTool = {
  name: 'create_order',
  description:
    'Đặt đơn theo bản báo giá gần nhất. Chỉ gọi khi khách đã nhận báo giá và tin nhắn mới nhất của khách đồng ý đặt. ' +
    'Không dùng khi khách còn hỏi hoặc muốn sửa; khi đó gọi lại quote_order. Công cụ không xác nhận thanh toán.',
  schema: z.object({}).strict(),
  async run(_input, ctx) {
    return conclude(await confirmOrder(ctx), ctx)
  },
}

export const resendPaymentTool = {
  name: 'resend_payment_info',
  description:
    'Gửi lại tin chuyển khoản và mã QR của đơn đang chờ thanh toán, theo tài khoản nhận tiền hiện tại của shop. ' +
    'Dùng khi khách hỏi lại số tài khoản, thông tin chuyển khoản hoặc mã QR. Không tạo đơn mới và không xác nhận thanh toán.',
  schema: z.object({}).strict(),
  async run(_input, ctx) {
    return conclude(await resendPayment(ctx), ctx)
  },
}

export const orderTools = [quoteOrderTool, createOrderTool, resendPaymentTool]
