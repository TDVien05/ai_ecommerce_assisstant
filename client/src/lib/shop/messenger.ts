import { api } from '@/lib/api'

export type MessengerConnection = {
  connected: boolean
  hasToken: boolean
  saved: boolean
  tokenStatus: 'none' | 'unverified' | 'valid' | 'invalid'
  webhookStatus: 'none' | 'unverified' | 'registered' | 'failed'
  webhookWarning: string | null
  tokenMask: string | null
  pageIdMask: string | null
  lastMessageAt: string | null
  canConfigure: boolean
  encryptionConfigured: boolean
}

type ConnectionResponse = { messenger: MessengerConnection }
type ConnectionInput = { pageId: string; accessToken: string; password: string }
export type OrderingRequirement = 'bank' | 'dispatch_province' | 'sepay'
export type MessengerReplyMode = {
  autoSend: boolean; autoSendPayment: boolean; serverEnabled: boolean; canConfigure: boolean
  autoOrder: boolean; orderingServerEnabled: boolean; orderingMissing: OrderingRequirement[]
}
type ReplyModeInput = Pick<MessengerReplyMode, 'autoSend' | 'autoSendPayment' | 'autoOrder'> & { password?: string }
type ReplyModeResponse = { replyMode: MessengerReplyMode }

export const messengerConfigApi = {
  get: (signal?: AbortSignal) => api.get<ConnectionResponse>('/shop/messenger', undefined, signal),
  set: (body: ConnectionInput) => api.put<ConnectionResponse>('/shop/messenger', body),
  retryWebhook: () => api.post<ConnectionResponse>('/shop/messenger/retry-webhook', {}),
  disconnect: (password: string) => api.post<ConnectionResponse>('/shop/messenger/disconnect', { password }),
  getReplyMode: (signal?: AbortSignal) => api.get<ReplyModeResponse>('/shop/messenger/reply-mode', undefined, signal),
  saveReplyMode: (body: ReplyModeInput) => api.put<ReplyModeResponse>('/shop/messenger/reply-mode', body),
}

export const messengerTokenLabels: Record<MessengerConnection['tokenStatus'], string> = {
  none: 'Chưa có mã truy cập',
  valid: 'Mã truy cập hợp lệ',
  invalid: 'Cần nhập lại mã truy cập',
  unverified: 'Chưa kiểm được quyền của mã truy cập',
}

export const messengerWebhookLabels: Record<MessengerConnection['webhookStatus'], string> = {
  none: 'Chưa đăng ký webhook',
  unverified: 'Chưa xác nhận đăng ký webhook',
  registered: 'Đã đăng ký webhook',
  failed: 'Đăng ký webhook chưa thành công',
}
