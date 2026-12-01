import type { AIEvent, Snapshot } from './types'

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  return list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]
}

/** Áp một sự kiện của AI lên trạng thái giao diện. Hàm thuần. */
export function applyEvent(state: Snapshot | null, event: AIEvent): Snapshot | null {
  if (event.type === 'snapshot') return event.snapshot
  if (!state) return state
  switch (event.type) {
    case 'messenger':
      return state
    case 'proactive':
      return event.proactive.revision > (state.proactive?.revision ?? 0)
        ? { ...state, proactive: event.proactive }
        : state
    case 'message': {
      const list = state.conversations[event.conversationId] ?? []
      return {
        ...state,
        conversations: { ...state.conversations, [event.conversationId]: upsert(list, event.message) },
      }
    }
    case 'session':
      return { ...state, sessions: upsert(state.sessions, event.session).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) }
    case 'sessionRemoved': {
      const conversations = { ...state.conversations }
      delete conversations[event.sessionId]
      return { ...state, conversations, sessions: state.sessions.filter((session) => session.id !== event.sessionId) }
    }
    case 'thread':
      return { ...state, threads: upsert(state.threads, event.thread) }
    case 'typing': {
      const others = state.typing.filter((id) => id !== event.conversationId)
      return { ...state, typing: event.value ? [...others, event.conversationId] : others }
    }
  }
}
