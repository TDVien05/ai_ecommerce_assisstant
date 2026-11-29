// Table `products`. Schema source: db/migrations/*.sql.
// price and cost are integer VND.
import { defineModel, bigint, bool, createdAt, int, json, opt, text, uuid, uuidPk } from '../../lib/entityColumns.js'

export const Product = defineModel('Product', 'products', {
  id:           uuidPk(),
  shop_id:      uuid(),
  sku:          opt(text()),
  name:         text(),
  description:  opt(text()),
  price:        bigint(),
  cost:         bigint(),
  stock:        int(),
  variants:     json(),
  image_url:    opt(text()),
  is_active:    bool(),
  tags:         { type: 'text', array: true, nullable: false },
  season:       opt(text()),
  category:     opt(text()),
  // Generated STORED column: the database derives it, the app never writes it.
  search_text:  { type: 'text', nullable: true, insert: false, update: false },
  created_at:   createdAt(),
})
