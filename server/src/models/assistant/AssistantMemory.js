import { createdAt, defineModel, key, opt, text, ts, updatedAt, uuid } from '../../lib/entityColumns.js'

export const AssistantMemory = defineModel('AssistantMemory', 'assistant_memories', {
  shop_id: key(uuid()),
  id: key(uuid()),
  content: text(),
  content_hash: text(),
  source: text(),
  created_by: opt(uuid()),
  created_at: createdAt(),
  updated_at: updatedAt(),
  deleted_at: opt(ts()),
})
