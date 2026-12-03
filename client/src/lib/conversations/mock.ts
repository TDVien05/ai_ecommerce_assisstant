import { ApiError } from '@/lib/api'
import { localFixture } from '@/lib/mockServer/localFixture'
import type { ChatLine, Conversation, ConversationsApi } from './types'

const conversations: Conversation[] = structuredClone(localFixture.conversations ?? [])
const lines: Record<string, ChatLine[]> = structuredClone(localFixture.lines ?? {})
const reply = <T>(data: T): Promise<T> => Promise.resolve(structuredClone(data))
function find(id: string) { const item = conversations.find((conversation) => conversation.id === id); if (!item) throw new ApiError(404, 'CONVERSATION_NOT_FOUND', 'Không tìm thấy hội thoại.'); return item }
async function demoSend(): Promise<never> {
  throw new ApiError(403, 'DEMO_ONLY', 'Bản thử không gửi tin đến khách.')
}
export const mockConversations: ConversationsApi = {
  async list() { return reply({ items: conversations }) },
  async reportImageError() {},
  async messages(id) { find(id); return reply({ items: lines[id] ?? [] }) },
  send: demoSend,
  approve: demoSend,
  reject: demoSend,
  retry: demoSend,
  async orderRequests(id) { find(id); return reply({ items: [] }) },
  approveOrder: demoSend,
  rejectOrder: demoSend,
  async update(id, body) { const conversation = find(id); Object.assign(conversation, body); return reply({ conversation }) },
  async remove(id) { conversations.splice(conversations.indexOf(find(id)), 1); delete lines[id] },
  async markCareSeen(id) { find(id) },
}
