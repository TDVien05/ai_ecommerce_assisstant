// Table `order_carts`. Schema source: db/migrations/order_carts.sql.
import { defineModel, json, opt, text, unique, updatedAt, uuid, uuidPk } from '../../lib/entityColumns.js'

export const OrderCart = defineModel('OrderCart', 'order_carts', {
  id:                uuidPk(),
  shop_id:           uuid(),
  conversation_id:   unique(uuid()),
  items:             json(),
  recipient_name:    opt(text()),
  recipient_phone:   opt(text()),
  recipient_address: opt(text()),
  province:          opt(text()),
  asked_province:    opt(text()),
  updated_at:        updatedAt(),
})
