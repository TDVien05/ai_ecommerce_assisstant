// Table `order_requests`. Schema source: db/migrations/order_requests.sql.
// Status changes stay on pg (withTransaction): they commit together with the order and its messages.
import { defineModel, bigint, bool, createdAt, json, opt, text, ts, unique, updatedAt, uuid, uuidPk } from '../../lib/entityColumns.js'

export const OrderRequest = defineModel('OrderRequest', 'order_requests', {
  id:                   uuidPk(),
  shop_id:              uuid(),
  conversation_id:      uuid(),
  customer_id:          uuid(),
  page_id:              text(),
  quote_mid:            text(),
  quote_message:        text(),
  confirm_mid:          opt(text()),
  items:                json(),
  recipient_name:       text(),
  recipient_phone:      text(),
  recipient_address:    text(),
  province:             text(),
  subtotal:             bigint(),
  shipping_fee:         bigint(),
  total:                bigint(),
  shipping_zone:        text(),
  shipping_fee_version: text(),
  status:               text(),
  order_id:             unique(opt(uuid())),
  automatic:            bool(),
  decided_by:           opt(uuid()),
  decided_at:           opt(ts()),
  created_at:           createdAt(),
  updated_at:           updatedAt(),
})
