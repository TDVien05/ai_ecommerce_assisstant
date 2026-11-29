import { z } from 'zod'
import * as productRepo from '../../../repositories/products/product.repository.js'
import * as customerRepo from '../../../repositories/messenger/customer.repository.js'
import * as orderRepo from '../../../repositories/orders/order.repository.js'
import * as gate from '../gate.service.js'
import { logger } from '../../../lib/logger.js'

/**
 * Tools the Messenger bot may call.
 *
 * Every tool receives `ctx` from the server ({ shopId, psid, conversationId }), never from the
 * model, so one customer cannot read another shop's data.
 */

const money = (value) => Math.round(Number(value))
const formatVnd = (value) => `${money(value).toLocaleString('vi-VN')} ₫`

// ---------------------------------------------------------------- search_products

export const searchProducts = {
  name: 'search_products',
  description:
    'Tìm sản phẩm còn hàng của shop theo từ khoá. Trả về mã sản phẩm, tên, giá, tồn kho. ' +
    'Chỉ tư vấn những sản phẩm công cụ này trả về.',
  schema: z.object({
    query: z.string().trim().max(100).describe('Từ khoá, ví dụ "áo thun trắng"'),
    limit: z.number().int().min(1).max(10).default(5),
  }).strict(),
  async run(input, ctx) {
    const rows = await productRepo.list(ctx.shopId, { q: input.query, limit: input.limit, activeOnly: true })
    return {
      items: rows.map((row) => ({
        productId: row.id,
        name: row.name,
        price: money(row.price),
        priceText: formatVnd(row.price),
        stock: row.stock,
        variants: row.variants ?? {},
      })),
      // An empty result is a legitimate answer: the model must say "không có", not invent one.
      note: rows.length ? undefined : 'Shop không có sản phẩm nào khớp từ khoá này.',
    }
  },
}

// ---------------------------------------------------------------- get_customer_profile

export const getCustomerProfile = {
  name: 'get_customer_profile',
  description: 'Xem họ tên, số điện thoại và địa chỉ đã lưu của khách đang nhắn tin.',
  schema: z.object({}).strict(),
  async run(_input, ctx) {
    const customer = await customerRepo.findByPsid(ctx.shopId, ctx.psid)
    if (!customer) return { name: null, phone: null, address: null }
    return { name: customer.name, phone: customer.phone, address: customer.address }
  },
}

// ---------------------------------------------------------------- check_payment_status

export const checkPaymentStatus = {
  name: 'check_payment_status',
  description:
    'Xem trạng thái thanh toán của một đơn theo mã đơn. Chỉ trả lời theo kết quả này, ' +
    'không tự xác nhận đã nhận tiền.',
  schema: z.object({
    paymentCode: z.string().trim().min(3).max(40).optional(),
  }).strict(),
  async run(input, ctx) {
    const code = input.paymentCode?.toUpperCase()
    if (!code) {
      return { status: null, note: 'Cần mã đơn để tra cứu.' }
    }
    const row = await orderRepo.findByPaymentCode(ctx.shopId, code)
    const customer = await customerRepo.findByPsid(ctx.shopId, ctx.psid)
    if (!customer || row?.customer_id !== customer.id) {
      return { status: null, note: 'Không tìm thấy đơn với mã này.' }
    }

    return {
      paymentCode: row.payment_code,
      status: row.status,
      total: money(row.total),
      totalText: formatVnd(row.total),
      paidAt: row.paid_at,
      expiresAt: row.expires_at,
      // Explicit reminder for the model: only the bank confirms money.
      note:
        row.status === 'PAID'
          ? 'Đơn đã được ngân hàng xác nhận thanh toán.'
          : 'Chưa ghi nhận thanh toán. Shop đang chờ ngân hàng xác nhận.',
    }
  },
}

// ---------------------------------------------------------------- handover_to_human

export const handoverToHuman = {
  name: 'handover_to_human',
  description:
    'Chuyển hội thoại cho chủ shop trả lời. Dùng khi khách phàn nàn, đòi hoàn tiền, ' +
    'xúc phạm, hoặc hỏi ngoài phạm vi bán hàng của shop.',
  schema: z.object({
    reason: z.string().trim().min(3).max(300),
  }).strict(),
  async run(_input, ctx) {
    await gate.pauseConversation(ctx.shopId, ctx.conversationId)
    logger.info({ shopId: ctx.shopId, conversationId: ctx.conversationId }, 'bot handed over to the owner')
    return {
      ok: true,
      note: 'Đã tạm dừng AI trong hội thoại để chủ shop tiếp quản.',
    }
  },
}

/** Every tool the bot may use. Order matters only for the model's prompt. */
export const botTools = [
  searchProducts,
  getCustomerProfile,
  checkPaymentStatus,
  handoverToHuman,
]
