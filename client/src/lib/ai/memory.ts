import { api } from '@/lib/api'
import { isReal } from '@/lib/realApi'
import type { AssistantMemory } from './types'

const path = '/assistant/memories'
const item = (id: string) => `${path}/${encodeURIComponent(id)}`

export const memoryApi = {
  enabled: isReal('assistant'),
  list: (signal?: AbortSignal) => isReal('assistant')
    ? api.get<{ memories: AssistantMemory[] }>(path, undefined, signal)
    : Promise.resolve({ memories: [] }),
  create: (content: string) => api.post<{ memory: AssistantMemory }>(path, { content }),
  update: (id: string, content: string) => api.patch<{ memory: AssistantMemory }>(item(id), { content }),
  remove: (id: string) => api.delete<void>(item(id)),
}
