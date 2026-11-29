import { api } from '@/lib/api'
import type { ConversationsApi } from './types'

const base = '/messenger'
const conversation = (id: string) => `${base}/conversations/${encodeURIComponent(id)}`
const draft = (id: string) => `${base}/drafts/${encodeURIComponent(id)}`

export const httpConversations: ConversationsApi = {
  list: (signal) => api.get(`${base}/conversations`, undefined, signal),
  messages: (id, signal) => api.get(`${conversation(id)}/messages`, undefined, signal),
  send: (id, body) => api.post(`${conversation(id)}/messages`, body),
  update: (id, body) => api.patch(conversation(id), body),
  approve: (id, content) => api.post(`${draft(id)}/approve`, content === undefined ? undefined : { content }),
  reject: (id) => api.post(`${draft(id)}/reject`),
  retry: (id) => api.post(`${draft(id)}/retry`),
}
