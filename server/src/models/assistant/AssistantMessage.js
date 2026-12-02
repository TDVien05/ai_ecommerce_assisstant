// Table `assistant_messages`. Schema source: db/migrations/*.sql.
// Primary key (shop_id, id). conversation_id is a session id, a thread id, 'alerts' or 'proactive'.
import { defineModel, createdAt, json, key, opt, serial, text, updatedAt, uuid } from '../../lib/entityColumns.js'

export const AssistantMessage = defineModel('AssistantMessage', 'assistant_messages', {
  shop_id:          key(uuid()),
  id:               key(text()),
  conversation_id:  text(),
  role:             text(),
  body:             json(),
  context:          opt(json()),
  seq:              serial(),
  created_at:       createdAt(),
  updated_at:       updatedAt(),
})
