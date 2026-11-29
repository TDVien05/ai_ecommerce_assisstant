import { mockConversations } from './mock'
import { httpConversations } from './http'
import { isReal } from '@/lib/realApi'

export const conversationsApi = isReal('conversations') ? httpConversations : mockConversations
export * from './types'
