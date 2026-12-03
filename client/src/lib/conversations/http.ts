import { api } from '@/lib/api'
import type { ConversationsApi } from './types'

const base = '/messenger'
const conversation = (id: string) => `${base}/conversations/${encodeURIComponent(id)}`
const draft = (id: string) => `${base}/drafts/${encodeURIComponent(id)}`
const orderRequest = (id: string) => `${base}/order-requests/${encodeURIComponent(id)}`

export const httpConversations: ConversationsApi = {
  list: (signal, options) => api.get(`${base}/conversations`, options?.refreshProfiles ? { refreshProfiles: '1' } : undefined, signal),
  reportImageError: (id, version) => api.post(`${conversation(id)}/profile-image-error`, { version }),
  messages: (id, signal, limit) => api.get(`${conversation(id)}/messages`, limit ? { limit: String(limit) } : undefined, signal),
  send: (id, body) => api.post(`${conversation(id)}/messages`, body),
  update: (id, body) => api.patch(conversation(id), body),
  remove: (id) => api.delete(conversation(id)),
  markCareSeen: (id) => api.post(`${conversation(id)}/care/seen`),
  approve: (id, content) => api.post(`${draft(id)}/approve`, content === undefined ? undefined : { content }),
  reject: (id) => api.post(`${draft(id)}/reject`),
  retry: (id) => api.post(`${draft(id)}/retry`),
  orderRequests: (id, signal) => api.get(`${conversation(id)}/order-requests`, undefined, signal),
  approveOrder: (id) => api.post(`${orderRequest(id)}/approve`),
  rejectOrder: (id) => api.post(`${orderRequest(id)}/reject`),
}
