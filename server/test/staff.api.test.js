import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'

process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL || 'postgres://localhost/test'
process.env.JWT_SECRET ||= 'test-secret-only'
const { STAFF_ROUTES, staffMay } = await import('../src/middlewares/staffGate.js')

const ID = '11111111-1111-4111-8111-111111111111'
const allowed = [
  ['GET', '/orders'], ['GET', `/orders/${ID}`], ['GET', `/orders/${ID}/payment`], ['PATCH', `/orders/${ID}/status`],
  ['GET', '/products'], ['GET', `/products/${ID}`], ['GET', '/alerts'], ['GET', `/alerts/${ID}`],
  ['GET', '/messenger/conversations'], ['PATCH', `/messenger/conversations/${ID}`],
  ['GET', `/messenger/conversations/${ID}/messages`], ['POST', `/messenger/conversations/${ID}/messages`],
  ['POST', `/messenger/conversations/${ID}/profile-image-error`], ['GET', `/messenger/conversations/${ID}/order-requests`],
  ['POST', `/messenger/drafts/${ID}/approve`], ['POST', `/messenger/drafts/${ID}/reject`], ['POST', `/messenger/drafts/${ID}/retry`],
  ['POST', `/messenger/order-requests/${ID}/approve`], ['POST', `/messenger/order-requests/${ID}/reject`],
]
const ownerOnly = [
  ['GET', '/finance/ledger'], ['GET', '/finance/report'], ['GET', '/finance/ledger-book'], ['POST', '/finance/ledger'],
  ['GET', '/assistant/stream'], ['POST', '/assistant/messages'], ['GET', '/assistant/memories'],
  ['POST', '/products'], ['PATCH', `/products/${ID}`], ['DELETE', `/products/${ID}`], ['POST', '/products/import'], ['GET', '/products/import-template'],
  ['POST', `/alerts/${ID}/hold`], ['POST', `/alerts/${ID}/dismiss`],
  ['GET', '/shop'], ['PUT', '/shop'], ['GET', '/shop/payment'], ['PUT', '/shop/payment'], ['PUT', '/shop/messenger'], ['PUT', '/shop/messenger/reply-mode'],
  ['GET', '/staff'], ['POST', '/staff'], ['PATCH', `/staff/${ID}`], ['POST', `/staff/${ID}/password`],
  ['POST', '/demo/reset'], ['POST', '/dev/simulate-payment'],
  ['GET', '/messenger/something-new'], ['DELETE', `/messenger/conversations/${ID}`],
]

test('nhân viên chỉ vào được đúng các đường dẫn được liệt kê', () => {
  for (const [method, path] of allowed) assert.equal(staffMay(method, path), true, `${method} ${path}`)
  for (const [method, path] of ownerOnly) assert.equal(staffMay(method, path), false, `${method} ${path}`)
  // Express bỏ qua hoa thường và dấu / cuối; sai khác chỉ được phép dẫn tới từ chối.
  assert.equal(staffMay('GET', '/products/import-template/'), false)
  assert.equal(staffMay('GET', '/products/IMPORT-TEMPLATE'), false)
  assert.equal(staffMay('HEAD', '/finance/ledger'), false)
  assert.ok(STAFF_ROUTES.length)
})

test('tài khoản nhân viên: tạo, giới hạn quyền, khóa, đặt lại và đổi mật khẩu', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  const { pool } = await import('../src/db/pool.js')
  const { env } = await import('../src/config/env.js')
  const { createApp } = await import('../src/app.js')
  const { insertOwners } = await import('../test-support/owners.js')
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api`
  const shop = randomUUID(), other = randomUUID(), demo = randomUUID(), order = randomUUID(), customer = randomUUID()
  const tokenOf = (shopId) => jwt.sign({ shopId }, env.JWT_SECRET, { subject: shopId })
  const call = (token, method, path, body) => fetch(base + path, {
    method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const status = async (...args) => (await call(...args)).status
  try {
    await pool.query('INSERT INTO shops (id,name,is_demo) VALUES ($1,$2,false),($3,$4,false),($5,$6,true)', [shop, 'A', other, 'B', demo, 'Demo'])
    await insertOwners(pool, [shop, other, demo])
    await pool.query('INSERT INTO customers (id,shop_id,psid,name) VALUES ($1,$2,$3,$4)', [customer, shop, randomUUID(), 'Khách'])
    await pool.query('INSERT INTO orders (id,shop_id,customer_id,payment_code,subtotal,total) VALUES ($1,$2,$3,$4,1000,1000)', [order, shop, customer, `DH${randomUUID().slice(0, 8)}`])
    const owner = tokenOf(shop)
    const product = (await (await call(owner, 'POST', '/products', { name: 'Ví da', price: 160000, cost: 90000, stock: 3 })).json()).item
    assert.equal(product.cost, 90000)

    const email = `nv-${randomUUID()}@staff.test`
    const input = { name: 'Nhân viên A', email: email.toUpperCase(), password: 'mat-khau-dau' }
    assert.equal(await status(tokenOf(demo), 'POST', '/staff', input), 403)
    assert.equal(await status(owner, 'POST', '/staff', { ...input, password: 'ngan' }), 400)
    assert.equal(await status(owner, 'POST', '/staff', { ...input, role: 'OWNER' }), 400)
    const created = await call(owner, 'POST', '/staff', input)
    assert.equal(created.status, 201)
    const { item } = await created.json()
    assert.deepEqual([item.email, item.name, item.disabled], [email, 'Nhân viên A', false])
    assert.equal('passwordHash' in item, false)
    assert.equal(await status(owner, 'POST', '/staff', input), 409)

    const login = async (password) => {
      const response = await call(null, 'POST', '/auth/login', { email, password })
      return { status: response.status, ...(await response.json()) }
    }
    let staff = (await login('mat-khau-dau')).token
    assert.equal((await (await call(staff, 'GET', '/auth/me')).json()).user.role, 'STAFF')
    assert.equal((await (await call(owner, 'GET', '/auth/me')).json()).user.role, 'OWNER')

    for (const [method, path] of ownerOnly) assert.equal(await status(staff, method, path.replace(ID, item.id), method === 'GET' ? undefined : {}), 403, `${method} ${path}`)
    const list = await (await call(staff, 'GET', '/products')).json()
    assert.equal(list.items[0].price, 160000)
    assert.equal('cost' in list.items[0], false)
    assert.equal('cost' in (await (await call(staff, 'GET', `/products/${product.id}`)).json()).item, false)
    for (const path of ['/orders', `/orders/${order}`, '/alerts', '/messenger/conversations']) assert.equal(await status(staff, 'GET', path), 200, path)
    assert.equal(await status(staff, 'PATCH', `/orders/${order}/status`, { status: 'CANCELLED' }), 403)
    assert.equal((await pool.query('SELECT status FROM orders WHERE id=$1', [order])).rows[0].status, 'AWAITING_PAYMENT')

    // Chủ cửa hàng khác không thấy và không đổi được nhân viên này; chủ không tự khóa mình qua đây.
    assert.deepEqual((await (await call(tokenOf(other), 'GET', '/staff')).json()).items, [])
    assert.equal(await status(tokenOf(other), 'PATCH', `/staff/${item.id}`, { disabled: true }), 404)
    assert.equal(await status(tokenOf(other), 'POST', `/staff/${item.id}/password`, { password: 'mat-khau-khac' }), 404)
    assert.equal(await status(owner, 'PATCH', `/staff/${shop}`, { disabled: true }), 404)

    // Khóa có hiệu lực ngay với phiên đang mở.
    assert.equal(await status(owner, 'PATCH', `/staff/${item.id}`, { disabled: true }), 200)
    assert.equal(await status(staff, 'GET', '/orders'), 401)
    assert.deepEqual(await login('mat-khau-dau').then((r) => [r.status, r.error.code]), [403, 'ACCOUNT_DISABLED'])
    assert.equal(await status(owner, 'PATCH', `/staff/${item.id}`, { disabled: false }), 200)
    assert.equal(await status(staff, 'GET', '/orders'), 401)
    staff = (await login('mat-khau-dau')).token

    assert.equal(await status(owner, 'POST', `/staff/${item.id}/password`, { password: 'mat-khau-moi' }), 204)
    assert.equal(await status(staff, 'GET', '/orders'), 401)
    assert.equal((await login('mat-khau-dau')).status, 401)
    staff = (await login('mat-khau-moi')).token

    assert.equal(await status(staff, 'POST', '/auth/password', { currentPassword: 'sai-mat-khau', newPassword: 'tu-doi-123' }), 400)
    const changed = await call(staff, 'POST', '/auth/password', { currentPassword: 'mat-khau-moi', newPassword: 'tu-doi-123' })
    assert.equal(changed.status, 200)
    const { token } = await changed.json()
    assert.equal(await status(staff, 'GET', '/orders'), 401)
    assert.equal(await status(token, 'GET', '/orders'), 200)

    // Token của tài khoản đã xóa không được coi là chủ cửa hàng.
    await pool.query('DELETE FROM users WHERE id=$1', [item.id])
    assert.equal(await status(token, 'GET', '/orders'), 401)
    assert.equal(await status(jwt.sign({ shopId: shop }, env.JWT_SECRET, { subject: randomUUID() }), 'GET', '/orders'), 401)
    assert.equal(await status(jwt.sign({ shopId: other }, env.JWT_SECRET, { subject: shop }), 'GET', '/orders'), 401)
  } finally {
    await new Promise((resolve) => server.close(resolve))
    await pool.end()
  }
})
