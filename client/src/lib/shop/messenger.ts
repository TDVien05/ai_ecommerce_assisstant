import { api } from '@/lib/api'

export type MessengerConnection = {
  connected: boolean
  hasToken: boolean
  tokenMask: string | null
  pageIdMask: string | null
  lastMessageAt: string | null
  canConfigure: boolean
  encryptionConfigured: boolean
}

type ConnectionResponse = { messenger: MessengerConnection }
type ConnectionInput = { pageId: string; accessToken: string; password: string }

export const messengerConfigApi = {
  get: (signal?: AbortSignal) => api.get<ConnectionResponse>('/shop/messenger', undefined, signal),
  set: (body: ConnectionInput) => api.put<ConnectionResponse>('/shop/messenger', body),
  disconnect: (password: string) => api.post<ConnectionResponse>('/shop/messenger/disconnect', { password }),
}
