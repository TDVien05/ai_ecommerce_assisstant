// Seed demo accounts: each user gets their own shop and ~20 products, no Facebook Page.
//
//   cd server
//   npm run seed:accounts
//
// Re-running is safe: only the shops belonging to these email addresses are wiped, then
// recreated. Every other shop/user/data already in the database is left untouched.
// All accounts share SEED_ACCOUNTS_PASSWORD from the environment (hashed with bcrypt before insert).
// The repo is public, so the password is never written in code or printed.
import 'dotenv/config'
import bcrypt from 'bcrypt'
import { pathToFileURL } from 'node:url'
import { env } from '../src/config/env.js'
import { pool, withTransaction } from '../src/db/pool.js'
import { PRODUCT_CATALOG } from '../src/lib/productCatalog.js'
import { TEMPLATE_PAGE_ID } from '../src/repositories/shop/shop.repository.js'

/** Why the configured password cannot be used, or null when it is fine. Never includes the value. */
export function seedPasswordProblem(password) {
  if (!password) return 'Chưa đặt SEED_ACCOUNTS_PASSWORD.'
  if (Buffer.byteLength(password, 'utf8') > 72) return 'SEED_ACCOUNTS_PASSWORD dài quá 72 byte.'
  return null
}

// Edit this list to add or rename demo accounts. Emails must be unique (users.email is UNIQUE).
export const SEED_ACCOUNTS = [
  { email: 'thuha@flowy.demo', ownerName: 'Nguyễn Thu Hà', shopName: 'Hà Boutique' },
  { email: 'minhanh@flowy.demo', ownerName: 'Trần Minh Anh', shopName: 'Minh Anh Store' },
  { email: 'hoaian@flowy.demo', ownerName: 'Lê Hoài An', shopName: 'Hoài An Fashion' },
]

// PRODUCT_CATALOG has 18 rows; these two bring each shop to 20 products.
const EXTRA_PRODUCTS = [
  { sku: 'MU-BUCKET', name: 'Mũ bucket vải', description: 'Mũ bucket vành mềm, che nắng tốt.', price: 120000, cost: 60000, stock: 20, category: 'Phụ kiện', season: 'ha', tags: ['mũ', 'bucket', 'mùa hè'] },
  { sku: 'THAT-LUNG-DA', name: 'Thắt lưng da', description: 'Thắt lưng da bò, khóa kim loại.', price: 220000, cost: 120000, stock: 15, category: 'Phụ kiện', season: 'bon_mua', tags: ['thắt lưng', 'da'] },
]

/**
 * Tables created after the 002_srs21 cascade migration (006_assistant.sql) reference shops
 * without ON DELETE CASCADE, so they are cleared explicitly. Every other shop-scoped table
 * (products, customers, orders, conversations, messages, ledger, payments, users, ...) cascades
 * when the shop row is deleted.
 */
const NO_CASCADE_TABLES = [
  'assistant_action_log',
  'assistant_alerts',
  'assistant_files',
  'assistant_steps',
  'assistant_threads',
]

async function findSeedShops(client) {
  const emails = SEED_ACCOUNTS.map((account) => account.email.toLowerCase())
  const { rows } = await client.query(
    `SELECT u.id AS user_id, lower(u.email) AS email, u.shop_id, s.name AS shop_name, s.fb_page_id, s.is_demo,
            (SELECT count(*)::int FROM users other
              WHERE other.shop_id = u.shop_id AND lower(other.email) <> lower(u.email)) AS other_users
       FROM users u JOIN shops s ON s.id = u.shop_id
      WHERE lower(u.email) = ANY($1::text[])`,
    [emails],
  )
  for (const row of rows) {
    if (row.is_demo || row.fb_page_id === TEMPLATE_PAGE_ID) {
      throw new Error(`Từ chối xoá ${row.email}: shop "${row.shop_name}" là shop template hoặc shop demo.`)
    }
    if (row.other_users > 0) {
      throw new Error(`Từ chối xoá ${row.email}: shop "${row.shop_name}" còn ${row.other_users} tài khoản khác.`)
    }
  }
  return rows
}

async function deleteSeedData(client, shopIds) {
  if (!shopIds.length) return { shops: 0 }
  for (const table of NO_CASCADE_TABLES) {
    await client.query(`DELETE FROM ${table} WHERE shop_id = ANY($1::uuid[])`, [shopIds])
  }
  // webhook_events uses ON DELETE SET NULL; these rows belong to the seed shop, so remove them.
  await client.query('DELETE FROM webhook_events WHERE shop_id = ANY($1::uuid[])', [shopIds])
  // Deleting the shop cascades to users and every other shop-scoped table.
  const result = await client.query('DELETE FROM shops WHERE id = ANY($1::uuid[])', [shopIds])
  return { shops: result.rowCount }
}

async function insertShop(client, account) {
  const { rows } = await client.query('INSERT INTO shops (name) VALUES ($1) RETURNING id', [account.shopName])
  return rows[0].id
}

async function insertUser(client, shopId, account, passwordHash) {
  const { rows } = await client.query(
    `INSERT INTO users (shop_id, email, password_hash, owner_name)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [shopId, account.email.toLowerCase(), passwordHash, account.ownerName],
  )
  return rows[0].id
}

function productsForShop() {
  return [...PRODUCT_CATALOG, ...EXTRA_PRODUCTS]
}

async function insertProducts(client, shopId) {
  let count = 0
  for (const product of productsForShop()) {
    const { sku, name, description, price, cost, stock, category, season, tags } = product
    await client.query(
      `INSERT INTO products (shop_id, sku, name, description, price, cost, stock, tags, season, category)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [shopId, sku, name, description, price, cost, stock, tags, season, category],
    )
    count += 1
  }
  return count
}

/**
 * @param {{ onlyMissing?: boolean }} [options]
 *   onlyMissing=true is the safe startup mode: create accounts whose email does not exist yet and
 *   never delete anything. The default (false) is the explicit reset used by `npm run seed:accounts`.
 */
export async function seedAccounts({ onlyMissing = false, password = env.SEED_ACCOUNTS_PASSWORD } = {}) {
  // Checked before any query, so a reset without a usable password deletes nothing.
  const problem = seedPasswordProblem(password)
  if (problem) throw new Error(problem)
  const passwordHash = await bcrypt.hash(password, 10)
  return withTransaction(async (client) => {
    if (onlyMissing) {
      const created = []
      const skipped = []
      for (const account of SEED_ACCOUNTS) {
        const { rows } = await client.query('SELECT 1 FROM users WHERE lower(email) = lower($1)', [account.email])
        if (rows.length) { skipped.push(account.email); continue }
        const shopId = await insertShop(client, account)
        const userId = await insertUser(client, shopId, account, passwordHash)
        const products = await insertProducts(client, shopId)
        created.push({ email: account.email, shopId, userId, products })
      }
      return { deletedShops: 0, created, skipped }
    }

    const existing = await findSeedShops(client)
    await deleteSeedData(client, existing.map((row) => row.shop_id))

    const created = []
    for (const account of SEED_ACCOUNTS) {
      const shopId = await insertShop(client, account)
      const userId = await insertUser(client, shopId, account, passwordHash)
      const products = await insertProducts(client, shopId)
      created.push({ email: account.email, shopId, userId, products })
    }
    return { deletedShops: existing.length, created, skipped: [] }
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const onlyMissing = process.argv.includes('--if-missing')
  seedAccounts({ onlyMissing })
    .then((result) => {
      if (onlyMissing) {
        console.log(`Seed tài khoản: tạo ${result.created.length}, bỏ qua ${result.skipped.length} đã có`)
      } else {
        console.log(`Seed tài khoản xong: xoá ${result.deletedShops} shop cũ`)
      }
      for (const account of result.created) {
        console.log(`  ${account.email} · ${account.products} sản phẩm · shop ${account.shopId}`)
      }
    })
    .catch((error) => { console.error('Seed tài khoản lỗi:', error.message); process.exitCode = 1 })
    .finally(() => pool.end())
}
