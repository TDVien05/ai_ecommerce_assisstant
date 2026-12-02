import { env } from '../../../config/env.js'

export const contextBudget = {
  historyTokens: env.ASSISTANT_HISTORY_TOKENS,
  messageTokens: env.ASSISTANT_MESSAGE_TOKENS,
  totalTokens: env.AI_CONTEXT_LIMIT_TOKENS,
  reserveTokens: 8000,
}
