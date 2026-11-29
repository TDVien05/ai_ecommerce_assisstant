import { z } from 'zod'
import { appError } from '../../../errors/index.js'
import { hasSensitiveDraftNumber } from '../../../lib/sensitiveText.js'
import { queueAssistantMessage, sendAssistantMessage } from '../../messenger/send.service.js'

export const draftText=z.string().trim().min(1).max(2000).refine(
  (value) => !value.includes('\0') && !hasSensitiveDraftNumber(value),
  'Nội dung tin nhắn có ký tự không hợp lệ hoặc dãy số nhạy cảm.',
)
export const approvedDraftSchema = z.object({ text: draftText, conversationId: z.string().uuid() }).strict()
export const messageOperation=z.object({entity:z.literal('customer_message'),action:z.literal('create'),data:z.object({text:draftText}).strict()}).strict()

// Delivery starts after the approval transaction commits.
export const sendCustomerMessage = sendAssistantMessage

export const messageChange={
  name:'send_customer_message',entity:'customer_message',standalone:true,messageDraft:true,
  schema:z.object({text:draftText,conversationId:z.string().uuid().nullable()}).strict(),
  async propose(change) { return {tool:this.name,input:{text:change.data.text,conversationId:null}} },
  describe() {return {steps:[{label:'Tin nhắn gửi khách',meta:'Bạn chọn người nhận, sửa nội dung và duyệt. Tin đã gửi không thể hoàn tác.',status:'needs'}]}},
  async apply(client,input,ctx) {
    const message = approvedDraftSchema.safeParse(input)
    if (!message.success) throw appError('BAD_REQUEST', 'Bạn cần chọn hội thoại và kiểm tra nội dung.')
    const outboxId = await queueAssistantMessage(ctx, message.data, client)
    return { before: null, after: { outboxId } }
  },
  async revert() {throw appError('STEP_CONFLICT','Tin đã gửi không thể hoàn tác.')},
}
