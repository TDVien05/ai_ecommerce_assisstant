type ProfileImage = { avatarUrl?: string | null; avatarVersion?: string | null }
export type MessageRecipient = ProfileImage & { id: string; name: string }

export type Conversation = ProfileImage & {
  id: string
  customerName: string
  aiPaused: boolean
  lastMessage: string | null
  updatedAt: string
  pendingDrafts?: number
}
export type DeliveryStatus = 'DRAFT' | 'APPROVED' | 'SENDING' | 'SENT' | 'FAILED' | 'UNKNOWN' | 'REJECTED' | 'EXPIRED'
export type ChatLine = {
  id: string
  role: 'user' | 'assistant' | 'tool'
  content: string
  createdAt: string
  status?: DeliveryStatus | null
  source?: 'bot' | 'bot_auto' | 'owner' | 'assistant' | null
  failureReason?: string | null
  failureMessage?: string | null
  canRetry?: boolean
}
export interface ConversationsApi {
  list(signal?: AbortSignal, options?: { refreshProfiles?: boolean }): Promise<{ items: Conversation[] }>
  reportImageError(id: string, version: string): Promise<void>
  messages(id: string, signal?: AbortSignal): Promise<{ items: ChatLine[] }>
  send(id: string, body: { content: string; requestId: string }): Promise<{ draft: { status: DeliveryStatus } }>
  update(id: string, body: { aiPaused: boolean }): Promise<{ conversation: Pick<Conversation, 'id' | 'aiPaused'> }>
  approve(id: string, content?: string): Promise<unknown>
  reject(id: string): Promise<unknown>
  retry(id: string): Promise<unknown>
}
