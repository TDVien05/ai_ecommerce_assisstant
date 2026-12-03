import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import jwt from 'jsonwebtoken'

process.env.NODE_ENV = 'test'
process.env.LOG_LEVEL = 'fatal'
process.env.JWT_SECRET = 'care-test-jwt'
process.env.APP_ENCRYPTION_KEY = randomUUID()
process.env.AI_MOCK = 'true'
process.env.AI_MOCK_SCRIPT = ''
process.env.PROACTIVE_ENABLED = 'true'
process.env.MESSENGER_AUTO_SEND_ENABLED = 'true'

const { createAgentRun, createShop, createUser, dbAvailable, dropShops, pool } = await import('../test-support/db.js')
const { createApp } = await import('../src/app.js')
const { encryptSecret } = await import('../src/lib/secrets.js')
const customers = await import('../src/repositories/messenger/customer.repository.js')
const conversations = await import('../src/repositories/messenger/conversation.repository.js')
const messages = await import('../src/repositories/messenger/message.repository.js')
const care = await import('../src/services/messenger/care.service.js')
const { handleMessengerEvent } = await import('../src/services/messenger/messenger.service.js')
const orders = await import('../src/services/orders/order.service.js')
const { withTransaction } = await import('../src/repositories/database.js')
const { scanProactive, loadProactive } = await import('../src/services/assistant/proactive.service.js')

const localFetch = globalThis.fetch
let server
let base
let online = false

before(async () => {
  online = await dbAvailable()
  if (!online) return
  server = createApp().listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  await pool.end()
})

const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000)

function mockMeta(t) {
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(new URL(url).hostname, 'graph.facebook.com')
    sent.push(JSON.parse(init.body).message.text)
    return Response.json({ message_id: randomUUID() })
  })
  return sent
}

async function setup(t, { inboundAt = minutesAgo(10), enabled = true } = {}) {
  const shop = await createShop('Care test', { fb_page_id: randomUUID(), fb_page_token: encryptSecret(randomUUID()) })
  t.after(() => dropShops(shop.id))
  const user = await createUser(shop.id, `${randomUUID()}@example.test`)
  const token = jwt.sign({ shopId: shop.id }, process.env.JWT_SECRET, { subject: user.id })
  const psid = randomUUID()
  const customer = await customers.upsertByPsid(shop.id, { psid })
  const conversation = await conversations.ensureForCustomer(shop.id, customer.id)
  await messages.createAt(shop.id, {
    conversationId: conversation.id, mid: randomUUID(), role: 'user', content: 'Mình lấy áo này',
    createdAt: inboundAt, messengerPageId: shop.fb_page_id,
  })
  const shopSays = (content, createdAt = new Date()) => messages.createAt(shop.id, {
    conversationId: conversation.id, mid: randomUUID(), role: 'assistant', content, createdAt,
  })
  await shopSays('Dạ shop nhận đơn', new Date(inboundAt.getTime() + 1000))
  const call = async (method, path, body, auth = token) => {
    const response = await localFetch(`${base}/api${path}`, {
      method, headers: { Authorization: `Bearer ${auth}`, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    })
    return { status: response.status, body: response.status === 204 ? null : await response.json() }
  }
  if (enabled) assert.equal((await call('PATCH', `/messenger/conversations/${conversation.id}`, { careEnabled: true })).status, 200)
  const order = async () => {
    const id = randomUUID()
    const code = `DH${id.slice(0, 8).toUpperCase()}`
    await pool.query(
      `INSERT INTO orders (id, shop_id, customer_id, payment_code, status, subtotal, total) VALUES ($1,$2,$3,$4,'SHIPPING',1000,1000)`,
      [id, shop.id, customer.id, code],
    )
    return { id, code }
  }
  const complete = async () => {
    const created = await order()
    assert.equal((await call('PATCH', `/orders/${created.id}/status`, { status: 'COMPLETED' })).status, 200)
    return created
  }
  const followups = async () => (await pool.query('SELECT * FROM care_followups WHERE shop_id = $1 ORDER BY created_at', [shop.id])).rows
  const row = async () => (await conversations.findById(shop.id, conversation.id))
  return { shop, user, psid, customer, conversation, call, order, complete, followups, row, shopSays }
}

const answer = (outcome, summary = 'Tóm tắt.') => async () => ({ message: { content: JSON.stringify({ outcome, summary }) } })

test('only a conversation with care turned on gets a question after its order completes', async (t) => {
  if (!online) return t.skip('PostgreSQL is not reachable')
  const sent = mockMeta(t)
  const off = await setup(t, { enabled: false })
  await off.complete()
  assert.deepEqual(await off.followups(), [])

  const on = await setup(t)
  const { code } = await on.complete()
  await care.sendDueCareMessages()
  assert.deepEqual(sent, [care.careQuestion(code)])
  const [followup] = await on.followups()
  assert.equal(followup.status, 'ASKED')
  const { rows } = await pool.query('SELECT source, status, approved_by FROM messenger_outbox WHERE shop_id = $1', [on.shop.id])
  assert.deepEqual(rows, [{ source: 'care', status: 'SENT', approved_by: null }])
  await care.sendDueCareMessages()
  assert.equal(sent.length, 1)
})

test('outside the 24 hour window the question waits for the customer and the owner is told', async (t) => {
  if (!online) return t.skip('PostgreSQL is not reachable')
  const sent = mockMeta(t)
  const s = await setup(t, { inboundAt: minutesAgo(30 * 60) })
  await s.complete()
  await care.sendDueCareMessages()
  assert.deepEqual(sent, [])
  assert.deepEqual((await s.followups()).map((f) => [f.status, f.failure_reason]), [['WAITING', 'WINDOW_CLOSED']])
  const inbox = await s.call('GET', '/messenger/conversations')
  assert.equal(inbox.body.items[0].careReports, 1)
  assert.equal(inbox.body.items[0].careEnabled, true)

  await messages.createAt(s.shop.id, {
    conversationId: s.conversation.id, mid: randomUUID(), role: 'user', content: 'Shop ơi',
    createdAt: new Date(), messengerPageId: s.shop.fb_page_id,
  })
  await care.sendDueCareMessages()
  const later = () => ({ now: new Date(Date.now() + care.CARE_QUIET_MS + 1000) })
  await care.sendDueCareMessages(later())
  assert.deepEqual(sent, [], 'the customer is answered first')
  assert.equal((await s.followups())[0].failure_reason, 'CONVERSATION_BUSY')
  await s.shopSays('Dạ shop đây')
  await care.sendDueCareMessages()
  assert.deepEqual(sent, [], 'a short pause after the answer')
  await care.sendDueCareMessages(later())
  assert.equal(sent.length, 1)
})

test('an open quote or a draft holds the question back', async (t) => {
  if (!online) return t.skip('PostgreSQL is not reachable')
  const sent = mockMeta(t)
  const s = await setup(t)
  await s.complete()
  const { rows: [quote] } = await pool.query(
    `INSERT INTO order_requests (shop_id, conversation_id, customer_id, page_id, quote_mid, quote_message,
       items, recipient_name, recipient_phone, recipient_address, province, subtotal, shipping_fee, total,
       shipping_zone, shipping_fee_version, status)
     VALUES ($1,$2,$3,$4,$5,'Báo giá','[]','A','0900000000','B','C',1,1,2,'z','v','QUOTED') RETURNING id`,
    [s.shop.id, s.conversation.id, s.customer.id, s.shop.fb_page_id, randomUUID()],
  )
  await care.sendDueCareMessages()
  assert.deepEqual(sent, [])
  await pool.query('DELETE FROM order_requests WHERE id = $1', [quote.id])
  await pool.query(
    `INSERT INTO messenger_outbox (shop_id, conversation_id, page_id, content, source, dedupe_key) VALUES ($1,$2,$3,'Nháp','bot',$4)`,
    [s.shop.id, s.conversation.id, s.shop.fb_page_id, randomUUID()],
  )
  await care.sendDueCareMessages()
  assert.deepEqual(sent, [])
  assert.equal((await s.followups())[0].status, 'WAITING')
})

test('unread care reports become a notice in the central chat', async (t) => {
  if (!online) return t.skip('PostgreSQL is not reachable')
  mockMeta(t)
  const s = await setup(t, { inboundAt: minutesAgo(30 * 60) })
  await s.complete()
  await care.sendDueCareMessages()
  await scanProactive(s.shop.id, { opened: true, force: true })
  const { notices } = await loadProactive(s.shop.id)
  assert.ok(notices.some((notice) => JSON.stringify(notice).includes('báo cáo chăm sóc khách chưa xem')))
})

test('a reported problem pauses the bot, acknowledges the customer and stays until the owner reads it', async (t) => {
  if (!online) return t.skip('PostgreSQL is not reachable')
  const sent = mockMeta(t)
  const s = await setup(t)
  const { code } = await s.complete()
  await care.sendDueCareMessages()
  const reply = (text, complete) => care.handleCareReply({ shopId: s.shop.id, conversationId: s.conversation.id, text, complete })

  assert.equal(await reply('Shop còn màu đen không', answer('other')), false)
  assert.equal((await s.followups())[0].status, 'ASKED')
  assert.equal(await reply('Áo bị rách tay', answer('issue', 'Áo bị rách.')), true)
  assert.equal(sent.at(-1), care.CARE_ISSUE_ACK)
  assert.equal((await s.row()).ai_paused, true)

  const view = await s.call('GET', `/messenger/conversations/${s.conversation.id}/messages`)
  assert.deepEqual(view.body.care, { orderCode: code, status: 'REPLIED', outcome: 'ISSUE', summary: 'Áo bị rách.', replyText: 'Áo bị rách tay', reason: null, unseen: true })
  assert.equal((await s.call('POST', `/messenger/conversations/${s.conversation.id}/care/seen`)).status, 204)
  const inbox = await s.call('GET', '/messenger/conversations')
  assert.equal(inbox.body.items[0].careReports, 0)
})

test('a happy answer is thanked and leaves the bot on', async (t) => {
  if (!online) return t.skip('PostgreSQL is not reachable')
  const sent = mockMeta(t)
  const s = await setup(t)
  await s.complete()
  await care.sendDueCareMessages()
  assert.equal(await care.handleCareReply({ shopId: s.shop.id, conversationId: s.conversation.id, text: 'Ổn nha shop', complete: answer('ok') }), true)
  assert.equal(sent.at(-1), care.CARE_THANKS)
  assert.equal((await s.row()).ai_paused, false)
})

test('a picture sent in answer is left to the owner without a reply', async (t) => {
  if (!online) return t.skip('PostgreSQL is not reachable')
  const sent = mockMeta(t)
  const s = await setup(t)
  await s.complete()
  await care.sendDueCareMessages()
  const mid = randomUUID()
  const result = await handleMessengerEvent({
    shopId: s.shop.id, externalId: mid, provider: 'messenger',
    payload: { entry: [{ id: s.shop.fb_page_id, messaging: [{ sender: { id: s.psid }, recipient: { id: s.shop.fb_page_id }, timestamp: Date.now(), message: { mid, attachments: [{ type: 'image', payload: { url: 'https://example.test/a.jpg' } }] } }] }] },
  })
  assert.equal(result.care, true)
  assert.equal(sent.length, 1)
  assert.equal((await s.followups())[0].outcome, 'UNCLEAR')
  assert.equal((await s.row()).ai_paused, true)
})

test('undoing a completion or turning care off drops the unsent question', async (t) => {
  if (!online) return t.skip('PostgreSQL is not reachable')
  const sent = mockMeta(t)
  const s = await setup(t)
  const created = await s.order()
  await withTransaction(async (client) => {
    const change = await orders.changeStatus(s.shop.id, created.code, 'COMPLETED', { id: created.id, status: 'SHIPPING' }, client)
    await orders.restoreStatus(s.shop.id, change.before, change.after, client)
  })
  assert.deepEqual(await s.followups(), [])

  await s.complete()
  await s.call('PATCH', `/messenger/conversations/${s.conversation.id}`, { careEnabled: false })
  await care.sendDueCareMessages()
  assert.deepEqual(sent, [])
  assert.equal((await s.followups())[0].status, 'CANCELLED')
})

test('the owner deletes a conversation; orders stay and staff may not', async (t) => {
  if (!online) return t.skip('PostgreSQL is not reachable')
  mockMeta(t)
  const s = await setup(t)
  await s.complete()
  await care.sendDueCareMessages()
  const run = await createAgentRun(s.shop.id)
  await pool.query('UPDATE agent_runs SET conversation_id = $1 WHERE id = $2', [s.conversation.id, run.id])
  const staff = await createUser(s.shop.id, `${randomUUID()}@example.test`)
  await pool.query("UPDATE users SET role = 'STAFF' WHERE id = $1", [staff.id])
  const staffToken = jwt.sign({ shopId: s.shop.id }, process.env.JWT_SECRET, { subject: staff.id })
  const path = `/messenger/conversations/${s.conversation.id}`
  assert.equal((await s.call('DELETE', path, undefined, staffToken)).status, 403)
  assert.equal((await s.call('PATCH', path, { careEnabled: false, aiPaused: true }, staffToken)).status, 403)
  assert.equal((await s.row()).ai_paused, false)

  const other = await setup(t)
  assert.equal((await other.call('DELETE', path)).status, 404)
  assert.equal((await s.call('DELETE', path)).status, 204)
  assert.equal(await s.row(), null)
  const count = async (sql) => (await pool.query(sql, [s.shop.id])).rows[0].count
  assert.equal(await count('SELECT count(*)::int FROM messenger_outbox WHERE shop_id = $1'), 0)
  assert.equal(await count('SELECT count(*)::int FROM care_followups WHERE shop_id = $1'), 0)
  assert.equal(await count('SELECT count(*)::int FROM orders WHERE shop_id = $1'), 1)
  assert.equal(await count('SELECT count(*)::int FROM customers WHERE shop_id = $1'), 1)
  assert.equal(await count('SELECT count(*)::int FROM agent_runs WHERE shop_id = $1 AND conversation_id IS NULL'), 1)
})
