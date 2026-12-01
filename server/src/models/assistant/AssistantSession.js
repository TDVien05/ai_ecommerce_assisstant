// Table `assistant_sessions`. Schema source: db/migrations/*.sql.
// Primary key (shop_id, id). A session of the central chat; deleted_at hides it from the history.
import { defineModel, createdAt, key, opt, text, ts, updatedAt, uuid } from '../../lib/entityColumns.js'

export const AssistantSession = defineModel('AssistantSession', 'assistant_sessions', {
  shop_id:     key(uuid()),
  id:          key(text()),
  title:       text(),
  created_at:  createdAt(),
  updated_at:  updatedAt(),
  deleted_at:  opt(ts()),
})
