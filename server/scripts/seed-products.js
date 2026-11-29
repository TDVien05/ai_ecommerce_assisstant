// Seed the demo product catalogue for one account's shop, idempotently by SKU.
//
//   cd server
//   npm run seed:products
//   npm run seed:products -- --email khac@example.com
//
// Rows whose SKU already exists in that shop are updated back to the catalogue values; rows
// missing are inserted. Never touches another shop's products.
import 'dotenv/config'
import { pathToFileURL } from 'node:url'
import { withTransaction } from '../src/repositories/database.js'
import { pool } from '../src/db/pool.js'
import * as productRepo from '../src/repositories/products/product.repository.js'
import { PRODUCT_CATALOG } from '../src/lib/productCatalog.js'

const DEFAULT_EMAIL = process.env.SEED_PRODUCTS_EMAIL ?? 'vientruong@gmail.com'

function readEmail(argv) {
  const index = argv.indexOf('--email')
  return (index === -1 ? DEFAULT_EMAIL : argv[index + 1] ?? DEFAULT_EMAIL).trim().toLowerCase()
}

export async function seedProducts(email = DEFAULT_EMAIL) {
  const { rows } = await pool.query(
    `SELECT u.shop_id, s.name FROM users u JOIN shops s ON s.id = u.shop_id
      WHERE lower(u.email) = $1`,
    [email.trim().toLowerCase()],
  )
  if (!rows.length) throw new Error(`Không tìm thấy tài khoản ${email}`)
  const { shop_id: shopId, name: shopName } = rows[0]

  const counts = await withTransaction(async (client) => {
    let created = 0
    let updated = 0
    for (const item of PRODUCT_CATALOG) {
      const existing = await productRepo.findBySku(shopId, item.sku, client)
      if (existing) {
        await productRepo.update(shopId, existing.id, {
          name: item.name,
          description: item.description,
          price: item.price,
          cost: item.cost,
          stock: item.stock,
          tags: item.tags,
          season: item.season,
          category: item.category,
        }, client)
        updated += 1
      } else {
        await productRepo.create(shopId, item, client)
        created += 1
      }
    }
    return { created, updated }
  })

  return { email, shopId, shopName, ...counts }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seedProducts(readEmail(process.argv.slice(2)))
    .then((result) => console.log(`Seed sản phẩm cho ${result.email} (${result.shopName}): thêm ${result.created}, cập nhật ${result.updated}`))
    .catch((error) => { console.error('Seed sản phẩm lỗi:', error.message); process.exitCode = 1 })
    .finally(() => pool.end())
}
