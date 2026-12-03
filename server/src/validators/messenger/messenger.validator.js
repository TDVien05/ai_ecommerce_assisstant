import { z } from 'zod'
import { validate } from '../validate.js'
import { MAX_MESSENGER_TEXT_LENGTH } from '../../services/messenger/draft.service.js'

/** Route input for the messenger feature. Schemas live here, not in routers. */
export const conversationId = validate(
  z.object({ id: z.string().uuid() }).strict(),
  'params',
  'Mã hội thoại không hợp lệ.',
)

export const conversationBody = validate(
  z.object({ aiPaused: z.boolean().optional(), careEnabled: z.boolean().optional() }).strict()
    .refine((body) => body.aiPaused !== undefined || body.careEnabled !== undefined),
  'body',
  'Trạng thái trợ lý không hợp lệ.',
)

export const inboxQuery = validate(
  z.object({ refreshProfiles: z.literal('1').optional() }).strict(), 'query', 'Yêu cầu tải hộp thư không hợp lệ.',
)

export const timelineQuery = validate(
  z.object({ limit: z.coerce.number().int().min(20).max(1000).optional() }).strict(), 'query', 'Yêu cầu tải tin nhắn không hợp lệ.',
)

export const profileImageBody = validate(
  z.object({ version: z.iso.datetime() }).strict(), 'body', 'Phiên bản ảnh không hợp lệ.',
)

export const draftId = validate(
  z.object({ id: z.string().uuid() }).strict(), 'params', 'Mã nháp không hợp lệ.',
)

const content = z.string().trim().min(1).refine(
  (value) => Array.from(value).length <= MAX_MESSENGER_TEXT_LENGTH && !value.includes('\0'),
)

export const orderRequestId = validate(
  z.object({ id: z.string().uuid() }).strict(), 'params', 'Mã yêu cầu đặt hàng không hợp lệ.',
)

export const approveBody = validate(
  z.object({ content: content.optional() }).strict().optional(), 'body', 'Nội dung tin nhắn không hợp lệ.',
)

export const rejectBody = validate(
  z.object({}).strict().optional(), 'body', 'Yêu cầu từ chối không hợp lệ.',
)

export const sendBody = validate(
  z.object({ content, requestId: z.string().uuid() }).strict(), 'body', 'Nội dung tin nhắn không hợp lệ.',
)
