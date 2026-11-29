// Input of the /api/products routes. See docs/ARCHITECTURE.md, section "Validators".
import { z } from 'zod'
import { validate } from '../validate.js'

const money = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const fields = {
  name: z.string().trim().min(1).max(200),
  sku: z.string().trim().max(100).nullable().optional(),
  description: z.string().max(1000).nullable().optional(),
  price: money,
  cost: money.optional(),
  stock: z.number().int().min(0).max(2147483647).optional(),
  variants: z.record(z.string(), z.unknown()).optional(),
  image_url: z.string().url().max(500).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
  season: z.enum(['xuan', 'ha', 'thu', 'dong', 'bon_mua']).nullable().optional(),
  category: z.string().trim().max(40).nullable().optional(),
}

/** :id of a product; a product of another shop answers 404, like one that does not exist. */
export const productId = validate(z.object({ id: z.string().uuid() }).strict(), 'params', 'Mã sản phẩm không hợp lệ.')

export const list = validate(z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  includeInactive: z.literal('1').optional(),
}).strict(), 'query', 'Bộ lọc không hợp lệ.')

export const create = validate(z.object(fields).strict(), 'body', 'Thông tin sản phẩm không hợp lệ.')

export const update = validate(
  z.object({
    ...fields,
    name: fields.name.optional(),
    price: fields.price.optional(),
    is_active: z.boolean().optional(),
  }).strict().refine((value) => Object.keys(value).length > 0, { message: 'Không có thay đổi.' }),
  'body', 'Thông tin sản phẩm không hợp lệ.',
)
