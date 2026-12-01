// GET/PUT /api/shop: owner settings; changing the receiving bank account needs the password again.
import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'

const enabled = Boolean(process.env.TEST_DATABASE_URL)
if (enabled) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL

test('cài đặt cửa hàng: xem, đổi tên, đổi tài khoản nhận tiền cần mật khẩu', { skip: !enabled, timeout: 20000 }, async () => {
  const { pool } = await import('../src/db/pool.js')
  const { env } = await import('../src/config/env.js')
  const { createApp } = await import('../src/app.js')
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}`
  const shopId = randomUUID(), userId = randomUUID(), demoId = randomUUID(), demoUser = randomUUID()
  const password = 'mat-khau-thu-123'
  try {
    await pool.query("INSERT INTO shops (id, name, bank_code, bank_account_number, bank_account_name) VALUES ($1,'Shop A','MB','1017588888','A'), ($2,'Shop thử','MB','1017588888','A')", [shopId, demoId])
    await pool.query('UPDATE shops SET is_demo = true WHERE id = $1', [demoId])
    const hash = await bcrypt.hash(password, 4)
    await pool.query('INSERT INTO users (id, shop_id, email, password_hash) VALUES ($1,$2,$3,$4), ($5,$6,$7,$4)', [userId, shopId, `${userId}@example.invalid`, hash, demoUser, demoId, `${demoUser}@example.invalid`])
    const call = async (owner, shop, method, body) => {
      const token = jwt.sign({ shopId: shop }, env.JWT_SECRET, { subject: owner, algorithm: 'HS256' })
      const res = await fetch(`${base}/api/shop`, { method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, ...(body && { body: JSON.stringify(body) }) })
      return { status: res.status, body: await res.json() }
    }
    const got = await call(userId, shopId, 'GET')
    assert.equal(got.status, 200)
    assert.deepEqual(got.body.shop, { name: 'Shop A', bankCode: 'MB', bankAccountNumber: '1017588888', bankAccountName: 'A', dispatchProvince: null })
    const renamed = await call(userId, shopId, 'PUT', { ...got.body.shop, name: 'Shop A mới' })
    assert.equal(renamed.status, 200)
    assert.equal(renamed.body.shop.name, 'Shop A mới')
    const province = await call(userId, shopId, 'PUT', { dispatchProvince: 'tp hcm' })
    assert.equal(province.status, 200)
    assert.equal(province.body.shop.dispatchProvince, 'TP. Hồ Chí Minh')
    const oldName = await call(userId, shopId, 'PUT', { dispatchProvince: 'Bình Dương' })
    assert.equal(oldName.status, 400)
    const kept = await call(userId, shopId, 'PUT', { name: 'Shop A mới' })
    assert.equal(kept.body.shop.dispatchProvince, 'TP. Hồ Chí Minh')
    const cleared = await call(userId, shopId, 'PUT', { dispatchProvince: null })
    assert.equal(cleared.body.shop.dispatchProvince, null)
    const noPassword = await call(userId, shopId, 'PUT', { bankAccountNumber: '999999999' })
    assert.equal(noPassword.status, 400)
    const wrong = await call(userId, shopId, 'PUT', { bankAccountNumber: '999999999', password: 'sai-mat-khau' })
    assert.equal(wrong.status, 400)
    assert.equal((await pool.query('SELECT bank_account_number FROM shops WHERE id = $1', [shopId])).rows[0].bank_account_number, '1017588888')
    const changed = await call(userId, shopId, 'PUT', { bankAccountNumber: '999999999', password })
    assert.equal(changed.status, 200)
    assert.equal(changed.body.shop.bankAccountNumber, '999999999')
    const demo = await call(demoUser, demoId, 'PUT', { bankAccountNumber: '999999999', password })
    assert.equal(demo.status, 403)
  } finally {
    server.close()
    await pool.query('DELETE FROM users WHERE shop_id IN ($1,$2)', [shopId, demoId])
    await pool.query('DELETE FROM shops WHERE id IN ($1,$2)', [shopId, demoId])
  }
})

after(async () => { if (enabled) { const { pool } = await import('../src/db/pool.js'); await pool.end() } })
