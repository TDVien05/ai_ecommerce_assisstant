// Table `customers`. Schema source: db/migrations/*.sql.
// Unique per (shop_id, psid). Never log the full phone number or address.
import { defineModel, createdAt, opt, text, ts, uuid, uuidPk } from '../../lib/entityColumns.js'

export const Customer = defineModel('Customer', 'customers', {
  id:          uuidPk(),
  shop_id:     uuid(),
  psid:        text(),
  name:        opt(text()),
  phone:       opt(text()),
  address:     opt(text()),
  created_at:  createdAt(),
  messenger_profile_page_id: opt(text()),
  messenger_profile_name: opt(text()),
  messenger_profile_picture: opt(text()),
  messenger_profile_fetched_at: opt(ts()),
  messenger_profile_attempted_at: opt(ts()),
  messenger_profile_image_retry_at: opt(ts()),
})
