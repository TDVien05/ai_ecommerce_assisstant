import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout } from 'node:timers/promises'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import pino from 'pino'

process.env.NODE_ENV = 'test'
process.env.LOG_LEVEL = 'info'
process.env.APP_ENCRYPTION_KEY = randomUUID()
process.env.JWT_SECRET = randomUUID()
process.env.FB_APP_SECRET = randomUUID()
delete process.env.FB_APP_ID
process.env.AI_MOCK = 'true'
process.env.AI_MOCK_SCRIPT = ''

const { pool, dbAvailable, createShop, createUser, dropShops } = await import('../test-support/db.js')
const { createApp } = await import('../src/app.js')
const { logger } = await import('../src/lib/logger.js')
const { decryptSecret } = await import('../src/lib/secrets.js')
const { migrateLegacyPageTokens } = await import('../src/services/messenger/connection.service.js')
const { registerMessengerHandlers } = await import('../src/services/messenger/messenger.service.js')
const { sendingPage } = await import('../src/services/messenger/send.service.js')
const { tryMessengerPageLock } = await import('../src/repositories/shop/shop.repository.js')

const localFetch = globalThis.fetch
let server
let base
let unregister

before(async () => {
  if (!(await dbAvailable())) return
  unregister = registerMessengerHandlers()
  server = createApp().listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  unregister?.()
  if (server) await new Promise((resolve) => server.close(resolve))
  await pool.end()
})

function captureLogs(t) {
  const logs = []
  t.mock.method(logger[pino.symbols.streamSym], 'write', (line) => { logs.push(line); return true })
  return logs
}

async function owner(t, fields) {
  const password = randomUUID()
  const shop = await createShop('Messenger connection test', fields)
  t.after(() => dropShops(shop.id))
  const user = await createUser(shop.id, `${randomUUID()}@example.test`)
  await pool.query('UPDATE users SET password_hash = $2 WHERE id = $1', [user.id, await bcrypt.hash(password, 4)])
  const auth = jwt.sign({ shopId: shop.id }, process.env.JWT_SECRET, { subject: user.id })
  return { shop, user, auth, password }
}

async function request(account, method, body, path = '') {
  const response = await localFetch(`${base}/api/shop/messenger${path}`, {
    method,
    headers: { Authorization: `Bearer ${account.auth}`, ...(body && { 'Content-Type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  })
  const payload = await response.json()
  return { status: response.status, payload }
}

function graph(t, respond) {
  return t.mock.method(globalThis, 'fetch', async (url, init) => {
    const target = new URL(url)
    assert.equal(target.hostname, 'graph.facebook.com')
    assert.match(target.pathname, /\/me$/)
    assert.equal(target.searchParams.get('fields'), 'id')
    assert.match(target.searchParams.get('appsecret_proof') ?? '', /^[a-f0-9]{64}$/)
    assert.equal(init.method ?? 'GET', 'GET')
    return respond(init.headers.Authorization)
  }).mock
}

async function webhook(pageId, mid) {
  const raw = JSON.stringify({
    object: 'page', entry: [{ id: pageId, messaging: [{
      sender: { id: randomUUID() }, recipient: { id: pageId }, timestamp: Date.now(),
      message: { mid, text: 'Hỏi hàng' },
    }] }],
  })
  const signature = createHmac('sha256', process.env.FB_APP_SECRET).update(raw).digest('hex')
  const response = await localFetch(`${base}/webhooks/messenger`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': `sha256=${signature}` },
    body: raw,
  })
  assert.equal(response.status, 200)
  for (let i = 0; i < 80; i += 1) {
    const event = (await pool.query('SELECT shop_id, status FROM webhook_events WHERE external_id = $1', [mid])).rows[0]
    if (event?.status === 'PROCESSED') return event
    await setTimeout(25)
  }
  assert.fail('Webhook did not finish')
}

test('kết nối mã hóa token, báo trạng thái thật và gỡ thì dừng gửi', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const logs = captureLogs(t)
  const account = await owner(t)
  const pageId = '123456789012345'
  const accessToken = randomUUID()
  const body = { pageId, accessToken, password: account.password }
  const calls = graph(t, (authorization) => {
    assert.equal(authorization, `Bearer ${accessToken}`)
    return Response.json({ id: pageId })
  })
  const invalid = await request(account, 'PUT', { ...body, password: 'wrong' })
  assert.equal(invalid.status, 400)
  assert.equal(calls.callCount(), 0)

  const connected = await request(account, 'PUT', body)
  assert.equal(connected.status, 200)
  assert.deepEqual(connected.payload.messenger, {
    connected: true, hasToken: true, tokenMask: `****${accessToken.slice(-4)}`, pageIdMask: '****2345',
    saved: true, tokenStatus: 'unverified', webhookStatus: 'unverified', webhookWarning: null,
    lastMessageAt: null, canConfigure: true, encryptionConfigured: true,
  })
  const stored = (await pool.query('SELECT fb_page_token FROM shops WHERE id = $1', [account.shop.id])).rows[0].fb_page_token
  assert.match(stored, /^v1:/)
  assert.equal(decryptSecret(stored), accessToken)
  assert.deepEqual(await sendingPage(account.shop.id), { pageId, token: accessToken, encryptedToken: stored })

  assert.equal((await webhook(pageId, randomUUID())).shop_id, account.shop.id)
  const updated = await request(account, 'GET')
  assert.ok(updated.payload.messenger.lastMessageAt)
  const other = await owner(t)
  const otherState = await request(other, 'GET')
  assert.equal(otherState.payload.messenger.connected, false)
  assert.equal(otherState.payload.messenger.tokenMask, null)

  assert.equal((await request(account, 'POST', { password: 'wrong' }, '/disconnect')).status, 400)
  const disconnected = await request(account, 'POST', { password: account.password }, '/disconnect')
  assert.equal(disconnected.payload.messenger.connected, false)
  assert.equal(disconnected.payload.messenger.lastMessageAt, null)
  assert.equal(disconnected.payload.messenger.pageIdMask, null)
  assert.match(disconnected.payload.messenger.webhookWarning, /Kết nối Trang cũ trong Flowy đã được gỡ/)
  await assert.rejects(() => sendingPage(account.shop.id), { code: 'MESSENGER_NOT_CONFIGURED' })
  assert.equal((await webhook(pageId, randomUUID())).shop_id, null)
  assert.equal(calls.callCount(), 1)

  assert.ok(logs.length > 0, 'request logger was exercised')
  const audit = await pool.query('SELECT before, after FROM assistant_action_log WHERE shop_id = $1', [account.shop.id])
  const observable = JSON.stringify({ invalid, connected, updated, otherState, disconnected, logs, audit: audit.rows })
  for (const privateValue of [accessToken, stored, account.password, pageId]) {
    assert.equal(observable.includes(privateValue), false)
  }
})

test('kiểm tra đúng Page, chặn Page trùng và cửa hàng dùng thử', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const logs = captureLogs(t)
  const account = await owner(t)
  const other = await owner(t)
  const demo = await owner(t, { is_demo: true })
  const expectedPage = '998877665544'
  const rejectedToken = randomUUID()
  const calls = graph(t, (authorization) => authorization === `Bearer ${rejectedToken}`
    ? Response.json({ error: { message: rejectedToken, code: 190 } }, { status: 401 })
    : Response.json({ id: expectedPage }))
  const body = { pageId: expectedPage, accessToken: randomUUID(), password: account.password }
  const invalid = await request(account, 'PUT', { ...body, accessToken: rejectedToken })
  assert.equal(invalid.status, 400)
  assert.equal(JSON.stringify({ invalid, logs }).includes(rejectedToken), false)
  assert.equal((await request(account, 'PUT', { ...body, pageId: '117722' })).status, 400)
  assert.equal((await request(account, 'GET')).payload.messenger.connected, false)
  assert.equal((await request(account, 'PUT', body)).status, 200)
  const duplicate = await request(other, 'PUT', { ...body, password: other.password })
  assert.equal(duplicate.status, 409)
  assert.equal((await request(demo, 'PUT', { ...body, password: demo.password })).status, 403)
  assert.equal((await request(demo, 'GET')).payload.messenger.canConfigure, false)
  assert.equal(calls.callCount(), 4)
})

test('đổi kết nối bận trả xung đột và không cập nhật thông tin Trang', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const account = await owner(t)
  const pageId = '533920145499'
  graph(t, () => Response.json({ id: pageId }))
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    assert.equal(await tryMessengerPageLock(pageId, db), true)
    const result = await request(account, 'PUT', { pageId, accessToken: randomUUID(), password: account.password })
    assert.equal(result.status, 409)
    assert.equal((await request(account, 'GET')).payload.messenger.saved, false)
  } finally {
    await db.query('ROLLBACK')
    db.release()
  }
})

test('khởi động có khóa chuyển token cũ sang mã hóa và có thể chạy lại', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const accessToken = randomUUID()
  const account = await owner(t, { fb_page_id: '99116554', fb_page_token: accessToken })
  await assert.rejects(() => sendingPage(account.shop.id), { code: 'MESSENGER_NOT_CONFIGURED' })
  await migrateLegacyPageTokens()
  const readStored = async () => (await pool.query(
    'SELECT fb_page_token FROM shops WHERE id = $1', [account.shop.id],
  )).rows[0].fb_page_token
  const encrypted = await readStored()
  assert.match(encrypted, /^v1:/)
  assert.equal(decryptSecret(encrypted), accessToken)
  await migrateLegacyPageTokens()
  assert.equal(await readStored(), encrypted)
})

test('máy chủ chưa cấu hình khóa không lưu hoặc xác thực token', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const account = await owner(t)
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    import assert from 'node:assert/strict'
    import { randomUUID } from 'node:crypto'
    import { setConnection, getConnection } from './src/services/messenger/connection.service.js'
    import { closeDatabase } from './src/config/database.js'
    const auth = JSON.parse(process.env.MESSENGER_TEST_AUTH)
    globalThis.fetch = () => assert.fail('Graph fetch without encryption key')
    try {
      await assert.rejects(
        () => setConnection(auth, { pageId: '1234500', password: process.env.MESSENGER_TEST_PASSWORD, accessToken: randomUUID() }),
        { code: 'NOT_CONFIGURED' },
      )
      const state = await getConnection(auth.shopId)
      assert.equal(state.encryptionConfigured, false)
      assert.equal(state.hasToken, false)
    } finally {
      await closeDatabase()
    }
  `], {
    env: {
      ...process.env, APP_ENCRYPTION_KEY: '',
      MESSENGER_TEST_AUTH: JSON.stringify({ shopId: account.shop.id, userId: account.user.id }),
      MESSENGER_TEST_PASSWORD: account.password,
    },
  })
})
