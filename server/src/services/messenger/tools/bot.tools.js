import { z } from 'zod'
import * as productRepo from '../../../repositories/products/product.repository.js'
import * as customerRepo from '../../../repositories/messenger/customer.repository.js'
import * as orderRepo from '../../../repositories/orders/order.repository.js'
import * as gate from '../gate.service.js'
import { findProductFacts, MAX_PRODUCTS_PER_REPLY } from '../product-info.js'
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

const seasonEnum = z.enum(['xuan', 'ha', 'thu', 'dong', 'bon_mua'])

const toItem = (row) => ({
  productId: row.id,
  name: row.name,
  price: money(row.price),
  priceText: formatVnd(row.price),
  stock: row.stock,
  category: row.category ?? null,
  season: row.season ?? null,
  tags: row.tags ?? [],
  variants: row.variants ?? {},
})

export const searchProducts = {
  name: 'search_products',
  description:
    'Tìm sản phẩm còn hàng của shop theo từ khoá, mùa, danh mục, thẻ hoặc giá tối đa. ' +
    'Từ khoá không dấu vẫn khớp. Trả về mã sản phẩm, tên, giá, tồn kho, danh mục, mùa, thẻ. ' +
    'Chỉ tư vấn những sản phẩm công cụ này trả về.',
  schema: z.object({
    query: z.string().trim().max(100).optional().describe('Từ khoá, ví dụ "áo thun", "áo khoác"'),
    season: seasonEnum.optional().describe('Mùa: xuan | ha | thu | dong | bon_mua'),
    category: z.string().trim().max(40).optional().describe('Danh mục, ví dụ "Áo", "Quần"'),
    tags: z.array(z.string().trim().max(40)).max(5).optional().describe('Thẻ, ví dụ ["mùa đông"]'),
    maxPrice: z.number().int().nonnegative().optional().describe('Giá bán tối đa, VND'),
    inStockOnly: z.boolean().default(true),
    limit: z.number().int().min(1).max(20).default(5),
  }).strict(),
  async run(input, ctx) {
    const rows = await productRepo.search(ctx.shopId, {
      q: input.query,
      season: input.season,
      category: input.category,
      tags: input.tags,
      maxPrice: input.maxPrice,
      inStockOnly: input.inStockOnly,
      limit: input.limit,
    })
    return {
      items: rows.map(toItem),
      // An empty result is a legitimate answer: the model must say "không có", not invent one.
      note: rows.length
        ? undefined
        : 'Shop không có sản phẩm nào khớp. Nếu câu hỏi theo nhóm/mùa, gọi browse_products một lần rồi tự chọn món phù hợp.',
    }
  },
}

// ---------------------------------------------------------------- browse_products

export const browseProducts = {
  name: 'browse_products',
  description:
    'Xem danh mục đang bán của shop khi tìm theo từ khoá không ra hoặc khi khách hỏi theo nhóm/mùa/dịp. ' +
    'Trả về danh sách gọn (mã, tên, giá, tồn kho, danh mục, mùa, thẻ) để tự chọn món phù hợp.',
  schema: z.object({
    season: seasonEnum.optional(),
    category: z.string().trim().max(40).optional(),
    tags: z.array(z.string().trim().max(40)).max(5).optional(),
    maxPrice: z.number().int().nonnegative().optional(),
    inStockOnly: z.boolean().default(true),
    limit: z.number().int().min(1).max(80).default(60),
  }).strict(),
  async run(input, ctx) {
    const rows = await productRepo.search(ctx.shopId, input)
    return {
      items: rows.map((row) => { const item = toItem(row); delete item.variants; return item }),
      note: rows.length >= input.limit
        ? 'Còn sản phẩm khác ngoài danh sách này; lọc thêm theo mùa, danh mục hoặc giá nếu cần.'
        : undefined,
    }
  },
}

// ---------------------------------------------------------------- get_product_info

export const getProductInfo = {
  name: 'get_product_info',
  description:
    'Xem đầy đủ thông tin shop đã ghi về sản phẩm đã tìm thấy (tên, giá, tồn kho, màu, size, mô tả). ' +
    'Gọi trước khi tư vấn chi tiết, và chỉ nói những gì công cụ này trả về.',
  schema: z.object({
    productIds: z.array(z.string().uuid()).min(1).max(MAX_PRODUCTS_PER_REPLY).describe('productId lấy từ search_products hoặc browse_products'),
  }).strict(),
  async run(input, ctx) {
    const items = await findProductFacts(ctx.shopId, input.productIds)
    if (ctx.turn && items.length) ctx.turn.productIds = items.map((item) => item.productId)
    return {
      items,
      note: items.length
        ? 'Chỉ dùng các thông tin này. Trường null là shop chưa ghi, không được đoán.'
        : 'Không có sản phẩm đang bán nào khớp. Tìm lại bằng search_products.',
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
    'Xem trạng thái thanh toán của một đơn theo mã đơn; bỏ trống mã để xem đơn gần nhất của khách. Chỉ trả lời theo kết quả này, ' +
    'không tự xác nhận đã nhận tiền.',
  schema: z.object({
    paymentCode: z.string().trim().min(3).max(40).optional(),
  }).strict(),
  async run(input, ctx) {
    const code = input.paymentCode?.toUpperCase()
    const customer = await customerRepo.findByPsid(ctx.shopId, ctx.psid)
    const row = customer && (code
      ? await orderRepo.findByPaymentCode(ctx.shopId, code)
      : await orderRepo.findLatestForCustomer(ctx.shopId, customer.id))
    if (!row || row.customer_id !== customer.id) {
      return { status: null, note: code ? 'Không tìm thấy đơn với mã này.' : 'Khách chưa có đơn gần đây.' }
    }
    if (ctx.turn) ctx.turn.checkedOrder = row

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
  browseProducts,
  getProductInfo,
  getCustomerProfile,
  checkPaymentStatus,
  handoverToHuman,
]
