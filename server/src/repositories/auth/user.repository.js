// All queries for the `users` table. See docs/ARCHITECTURE.md, section "Repositories".
// On TypeORM (models/auth/User.js), except create(), which must join the demo copy's pg transaction.
import { getRepository, transaction, query } from '../../config/database.js'
import { User } from '../../models/auth/User.js'
import { Shop } from '../../models/shop/Shop.js'

export async function passwordHashForOwner(shopId, userId, db) {
  const { rows } = await query('SELECT password_hash FROM users WHERE shop_id=$1 AND id=$2', [shopId,userId], db)
  return rows[0]?.password_hash ?? null
}

/** Login lookup: { id, shopId, email, passwordHash } or null. */
export const findByEmail = async (email) => {
  const users = await getRepository(User)
  return users.findOne({
    where: { email },
    select: { id: true, shopId: true, email: true, passwordHash: true, disabledAt: true, sessionVersion: true },
  })
}

/** Session lookup: { id, email, ownerName, shopId, shopName, isDemo } or null. */
export const findWithShop = async (id) => {
  const users = await getRepository(User)
  const row = await users.createQueryBuilder('u')
    .innerJoin(Shop, 's', 's.id = u.shopId')
    .select('u.id', 'id')
    .addSelect('u.email', 'email')
    .addSelect('u.ownerName', 'ownerName')
    .addSelect('u.role', 'role')
    .addSelect('s.id', 'shopId')
    .addSelect('s.name', 'shopName')
    .addSelect('s.isDemo', 'isDemo')
    .where('u.id = :id', { id })
    .getRawOne()
  return row ?? null
}

/**
 * Registration: create the shop and its owner in one TypeORM transaction.
 * Returns { shopId, userId }. A taken email fails with code 23505 / constraint users_email_key.
 */
export const registerOwner = ({ shopName, email, passwordHash, ownerName }) => transaction(async (manager) => {
  const shop = await manager.getRepository(Shop).insert({ name: shopName })
  const shopId = shop.identifiers[0].id
  const user = await manager.getRepository(User).insert({ shopId, email, passwordHash, ownerName })
  return { shopId, userId: user.identifiers[0].id }
})

/** Demo owner, inside the caller's pg transaction (services/demo/demo.service.js). */
export async function create({ shopId, email, passwordHash, ownerName }, db) {
  const { rows } = await query(
    'INSERT INTO users (shop_id, email, password_hash, owner_name) VALUES ($1, $2, $3, $4) RETURNING id',
    [shopId, email, passwordHash, ownerName],
    db,
  )
  return rows[0]
}

/** What every request checks: { role, disabled_at, session_version } or null. */
export async function findAccount(shopId, userId, db) {
  const { rows } = await query('SELECT role, disabled_at, session_version FROM users WHERE shop_id = $1 AND id = $2', [shopId, userId], db)
  return rows[0] ?? null
}

/** Change one's own password; ends older sessions. Returns the new session version. */
export async function setOwnPassword(shopId, userId, passwordHash, db) {
  const { rows } = await query(
    'UPDATE users SET password_hash = $3, session_version = session_version + 1 WHERE shop_id = $1 AND id = $2 RETURNING session_version',
    [shopId, userId, passwordHash], db,
  )
  return rows[0]?.session_version ?? null
}

const staffColumns = 'id, email, owner_name, disabled_at, created_at'

export async function listStaff(shopId, db) {
  const { rows } = await query(`SELECT ${staffColumns} FROM users WHERE shop_id = $1 AND role = 'STAFF' ORDER BY created_at, id`, [shopId], db)
  return rows
}

export async function createStaff(shopId, { email, passwordHash, name }, db) {
  const { rows } = await query(
    `INSERT INTO users (shop_id, email, password_hash, owner_name, role) VALUES ($1, $2, $3, $4, 'STAFF') RETURNING ${staffColumns}`,
    [shopId, email, passwordHash, name], db,
  )
  return rows[0]
}

export async function setStaffDisabled(shopId, id, disabled, db) {
  const { rows } = await query(
    `UPDATE users SET disabled_at = CASE WHEN $3 THEN COALESCE(disabled_at, now()) END, session_version = session_version + 1
      WHERE shop_id = $1 AND id = $2 AND role = 'STAFF' RETURNING ${staffColumns}`,
    [shopId, id, disabled], db,
  )
  return rows[0] ?? null
}

export async function setStaffPassword(shopId, id, passwordHash, db) {
  const { rows } = await query(
    `UPDATE users SET password_hash = $3, session_version = session_version + 1
      WHERE shop_id = $1 AND id = $2 AND role = 'STAFF' RETURNING id`,
    [shopId, id, passwordHash], db,
  )
  return rows.length > 0
}
