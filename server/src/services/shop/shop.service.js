import { z } from 'zod'
import { withTransaction } from '../../repositories/database.js'
import { findShop, saveShop, findById } from '../../repositories/shop/shop.repository.js'
import { verifyOwnerPassword } from '../auth/owner-password.js'
import { appError, badRequest } from '../../errors/index.js'
import { PROVINCE_NAMES, findProvince } from '../../lib/shipping/provinces.js'

const textOrNull = (max) => z.string().trim().min(1).max(max).nullable()
const patchSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  bankCode: z.string().trim().regex(/^[A-Za-z0-9]{2,20}$/).transform((v) => v.toUpperCase()).nullable().optional(),
  bankAccountNumber: z.string().trim().regex(/^\d{5,32}$/).nullable().optional(),
  bankAccountName: textOrNull(120).optional(),
  // Stored as the canonical name, so the shipping fee can always read it.
  dispatchProvince: z.string().max(60).transform(findProvince).pipe(z.string()).nullable().optional(),
}).strict().refine((value) => Object.keys(value).length > 0)

const toSettings = (row) => ({
  name: row.name,
  bankCode: row.bank_code,
  bankAccountNumber: row.bank_account_number,
  bankAccountName: row.bank_account_name,
  dispatchProvince: row.dispatch_province,
})

function validateShopId(shopId) {
  if (!z.string().uuid().safeParse(shopId).success) throw badRequest('Cửa hàng không hợp lệ.')
}

/** Provinces a shop can ship from, for the settings form. */
export const listProvinces = () => [...PROVINCE_NAMES]

export async function getShopSettings(shopId, { client } = {}) {
  validateShopId(shopId)
  const row = await findShop(shopId, { client })
  if (!row) throw appError('SHOP_NOT_FOUND', 'Không tìm thấy cửa hàng.')
  return toSettings(row)
}

// Caller-supplied client must already be inside a transaction. This service does not
// grant approval; an agent must call it only after the user approves the change.
export async function updateShopSettings(shopId, patch, { client } = {}) {
  validateShopId(shopId)
  const parsed = patchSchema.safeParse(patch)
  if (!parsed.success) throw badRequest('Thông tin cửa hàng không hợp lệ.')
  const update = async (db) => {
    const row = await findShop(shopId, { client: db, lock: true })
    if (!row) throw appError('SHOP_NOT_FOUND', 'Không tìm thấy cửa hàng.')
    const before = toSettings(row)
    const after = toSettings(await saveShop(shopId, { ...before, ...parsed.data }, db))
    return { before, after }
  }
  return client ? update(client) : withTransaction(update)
}

const bankFields = ['bankCode', 'bankAccountNumber', 'bankAccountName']

/**
 * Settings page of the signed-in owner. A change to the receiving bank account is sensitive
 * (customers pay into it), so it needs the owner's password again and is refused for demo shops.
 */
export async function updateOwnSettings(auth, { password, ...patch }) {
  const current = await getShopSettings(auth.shopId)
  const norm = (field, value) => {
    if (value === null || value === undefined || String(value).trim() === '') return null
    return field === 'bankCode' ? String(value).trim().toUpperCase() : String(value).trim()
  }
  const bankChanged = bankFields.some((field) => Object.hasOwn(patch, field)
    && norm(field, patch[field]) !== norm(field, current[field]))
  if (bankChanged) {
    const shop = await findById(auth.shopId)
    if (shop?.is_demo) throw appError('FORBIDDEN', 'Cửa hàng dùng thử không đổi được tài khoản nhận tiền.')
    await verifyOwnerPassword(auth, password)
  }
  return (await updateShopSettings(auth.shopId, patch)).after
}

/** Check the owner's password so the form can enable "save" before touching the bank account. */
export async function verifyOwnerPasswordForSettings(auth, password) {
  const shop = await findById(auth.shopId)
  if (shop?.is_demo) throw appError('FORBIDDEN', 'Cửa hàng dùng thử không đổi được tài khoản nhận tiền.')
  await verifyOwnerPassword(auth, password)
}
