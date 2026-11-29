import { z } from 'zod'
import { validate } from '../validate.js'

export const setPaymentSecret = validate(
  z.object({
    secret: z.string().trim().min(16).max(256),
    provider: z.enum(['sepay']).default('sepay'),
  }).strict(),
  'body',
  'Webhook secret không hợp lệ.',
)

const ownerPassword = z.string().min(1).refine((value) => Buffer.byteLength(value, 'utf8') <= 72)

export const setMessengerConnection = validate(z.object({
  pageId: z.string().trim().regex(/^\d{1,32}$/),
  accessToken: z.string().trim().max(2048).regex(/^[!-~]+$/),
  password: ownerPassword,
}).strict(), 'body', 'Vui lòng kiểm tra Page ID, Page access token và mật khẩu.')

export const disconnectMessenger = validate(
  z.object({ password: ownerPassword }).strict(), 'body', 'Bạn cần nhập lại mật khẩu để gỡ kết nối.',
)
