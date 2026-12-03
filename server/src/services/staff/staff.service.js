// The owner's staff accounts. Every change is limited to STAFF rows of the caller's shop.
import bcrypt from 'bcrypt'
import { env } from '../../config/env.js'
import { appError } from '../../errors/index.js'
import * as userRepo from '../../repositories/auth/user.repository.js'
import * as shopRepo from '../../repositories/shop/shop.repository.js'

const missing = () => appError('STAFF_NOT_FOUND')
const taken = () => appError('EMAIL_EXISTS', 'Email này đã được đăng ký.')
const view = (row) => ({ id: row.id, email: row.email, name: row.owner_name ?? '', disabled: row.disabled_at !== null, createdAt: row.created_at })

export async function listStaff(shopId) {
  return (await userRepo.listStaff(shopId)).map(view)
}

export async function createStaff(shopId, { name, email, password }) {
  // Anyone can open a demo shop, so it must not be able to claim real email addresses.
  if ((await shopRepo.findDemoFlag(shopId))?.is_demo) throw appError('FORBIDDEN', 'Cửa hàng dùng thử không tạo được tài khoản nhân viên.')
  if (email === env.DEMO_EMAIL?.trim().toLowerCase()) throw taken()
  try {
    return view(await userRepo.createStaff(shopId, { email, passwordHash: await bcrypt.hash(password, 10), name }))
  } catch (error) {
    if (error.code === '23505' && error.constraint === 'users_email_key') throw taken()
    throw error
  }
}

/** Locking or unlocking also ends the person's current sessions. */
export async function setDisabled(shopId, id, disabled) {
  const row = await userRepo.setStaffDisabled(shopId, id, disabled)
  if (!row) throw missing()
  return view(row)
}

export async function resetPassword(shopId, id, password) {
  if (!await userRepo.setStaffPassword(shopId, id, await bcrypt.hash(password, 10))) throw missing()
}
