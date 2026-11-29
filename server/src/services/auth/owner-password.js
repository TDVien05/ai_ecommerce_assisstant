import bcrypt from 'bcrypt'
import { appError } from '../../errors/index.js'
import { passwordHashForOwner } from '../../repositories/auth/user.repository.js'

const attempts = new Map()
const windowMs = 15 * 60 * 1000
const limit = 5

export async function verifyOwnerPassword({ shopId, userId }, password, db) {
  if (typeof password !== 'string' || !password) throw appError('BAD_REQUEST', 'Bạn cần nhập lại mật khẩu.')
  const now = Date.now()
  const key = `${shopId}:${userId}`
  for (const [item, value] of attempts) {
    if (value.expires <= now) attempts.delete(item)
  }
  const entry = attempts.get(key) ?? { count: 0, expires: now + windowMs }
  if (entry.count >= limit) throw appError('TOO_MANY_ATTEMPTS', 'Bạn đã thử quá nhiều lần. Vui lòng thử lại sau 15 phút.')
  entry.count += 1
  attempts.set(key, entry)
  const hash = await passwordHashForOwner(shopId, userId, db)
  if (!hash || !await bcrypt.compare(password, hash)) throw appError('BAD_REQUEST', 'Mật khẩu không đúng.')
  if (attempts.get(key) === entry) attempts.delete(key)
}
