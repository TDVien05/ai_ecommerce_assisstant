type ProfileImage = { avatarUrl?: string | null; avatarVersion?: string | null }
export type MessageRecipient = ProfileImage & { id: string; name: string }

export type Conversation = ProfileImage & {
  id: string
  customerName: string
  aiPaused: boolean
  lastMessage: string | null
  updatedAt: string
  pendingDrafts?: number
  /** Đơn khách đã đồng ý, đang chờ chủ shop xác nhận. */
  pendingOrders?: number
  lastInboundId?: string | null
  /** Chủ shop bật hỏi thăm khách sau khi đơn hoàn tất. */
  careEnabled?: boolean
  /** Báo cáo chăm sóc chủ shop chưa đọc. */
  careReports?: number
}
/** Lần hỏi thăm gần nhất của hội thoại. */
export type CareReport = {
  orderCode: string
  status: 'PENDING' | 'WAITING' | 'ASKED' | 'REPLIED' | 'FAILED'
  outcome: 'OK' | 'ISSUE' | 'UNCLEAR' | null
  summary: string | null
  replyText: string | null
  reason: string | null
  unseen: boolean
}
export type MessengerUpdate = {
  type: 'messenger'
  conversationId: string
  change: 'inbound' | 'draft' | 'delivery' | 'pause' | 'profile' | 'order' | 'care' | 'deleted'
}
type DraftResponse = { draft: { status: DeliveryStatus; failureReason?: string | null } }
export type DeliveryStatus = 'DRAFT' | 'APPROVED' | 'SENDING' | 'SENT' | 'FAILED' | 'UNKNOWN' | 'REJECTED' | 'EXPIRED'
export type ChatLine = {
  id: string
  role: 'user' | 'assistant' | 'tool'
  content: string
  createdAt: string
  /** Ảnh shop gửi kèm tin, ví dụ mã QR. Ảnh khách gửi nằm trong `content` dạng `[image] <url>`. */
  imageUrl?: string | null
  status?: DeliveryStatus | null
  source?: 'bot' | 'bot_auto' | 'owner' | 'assistant' | 'order' | 'care' | null
  failureReason?: string | null
  failureMessage?: string | null
  canRetry?: boolean
}
/** Yêu cầu đặt hàng qua bot. Mọi số tiền do máy chủ tính. */
export type OrderRequest = {
  id: string
  status: 'PENDING' | 'ORDERED' | 'REJECTED'
  items: { name: string; quantity: number; size: string | null; color: string | null; unitPrice: number }[]
  recipientName: string
  recipientPhone: string
  recipientAddress: string
  province: string
  subtotal: number
  shippingFee: number
  total: number
  shippingZone: string
  shippingFeeVersion: string
  paymentCode: string | null
  createdAt: string
}
export interface ConversationsApi {
  orderRequests(id: string, signal?: AbortSignal): Promise<{ items: OrderRequest[] }>
  /** Tạo đơn và gửi tin thanh toán. Gọi lại không tạo thêm đơn. */
  approveOrder(requestId: string): Promise<{ request: OrderRequest; deliveries: { status: DeliveryStatus }[] }>
  rejectOrder(requestId: string): Promise<{ request: OrderRequest }>
  list(signal?: AbortSignal, options?: { refreshProfiles?: boolean }): Promise<{ items: Conversation[] }>
  reportImageError(id: string, version: string): Promise<void>
  /** `limit` mục mới nhất; `hasMore` khi còn tin cũ hơn. */
  messages(id: string, signal?: AbortSignal, limit?: number): Promise<{ items: ChatLine[]; hasMore?: boolean; care?: CareReport | null }>
  send(id: string, body: { content: string; requestId: string }): Promise<{ draft: { status: DeliveryStatus } }>
  update(id: string, body: { aiPaused?: boolean; careEnabled?: boolean }): Promise<{ conversation: Pick<Conversation, 'id' | 'aiPaused'> }>
  /** Xóa hội thoại và tin nhắn khỏi hệ thống. Đơn hàng và khách hàng được giữ. */
  remove(id: string): Promise<void>
  markCareSeen(id: string): Promise<void>
  approve(id: string, content?: string): Promise<DraftResponse>
  reject(id: string): Promise<DraftResponse>
  retry(id: string): Promise<unknown>
}
