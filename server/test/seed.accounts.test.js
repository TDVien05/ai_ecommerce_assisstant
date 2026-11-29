process.env.NODE_ENV = 'test'
process.env.LOG_LEVEL = 'fatal'
process.env.JWT_SECRET ??= 'test-secret-only'

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const { pool, dbAvailable } = await import('../test-support/db.js')
const { seedAccounts, seedPasswordProblem, SEED_ACCOUNTS } = await import('../scripts/seed-accounts.js')

after(() => pool.end())

const emails = SEED_ACCOUNTS.map((account) => account.email)
const readUsers = async () => (await pool.query(
  'SELECT email, shop_id, password_hash FROM users WHERE email = ANY($1::text[]) ORDER BY email', [emails],
)).rows

test('mật khẩu seed phải được cấu hình và không quá 72 byte, không giới hạn tối thiểu', () => {
  for (const bad of [undefined, '', 'x'.repeat(73)]) assert.ok(seedPasswordProblem(bad))
  for (const good of ['a', randomUUID()]) assert.equal(seedPasswordProblem(good), null)
  const long = 'y'.repeat(73)
  assert.equal(seedPasswordProblem(long).includes(long), false)
})

test('không có mật khẩu dùng được thì không tạo và không xoá tài khoản nào', async (t) => {
  if (!(await dbAvailable())) return t.skip('PostgreSQL không truy cập được')
  const before = await readUsers()
  for (const onlyMissing of [true, false]) {
    await assert.rejects(seedAccounts({ onlyMissing, password: '' }), /SEED_ACCOUNTS_PASSWORD/)
    await assert.rejects(seedAccounts({ onlyMissing, password: 'x'.repeat(73) }), /SEED_ACCOUNTS_PASSWORD/)
  }
  assert.deepEqual(await readUsers(), before)
})
