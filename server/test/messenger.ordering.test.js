// Ordering through the Messenger bot, end to end against PostgreSQL. The model is scripted and
// runs through the real tool loop; Meta is faked.
import assert from 'node:assert/strict'
import { randomInt, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { after, before, test } from 'node:test'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'

process.env.NODE_ENV = 'test'
process.env.LOG_LEVEL = 'fatal'
process.env.JWT_SECRET = randomUUID()
process.env.APP_ENCRYPTION_KEY = randomUUID()
process.env.AI_MOCK = 'true'
process.env.AI_MOCK_SCRIPT = ''
process.env.PROACTIVE_ENABLED = 'false'
process.env.MESSENGER_AUTO_SEND_ENABLED = 'true'
process.env.MESSENGER_AUTO_ORDER_ENABLED = 'true'
process.env.MESSENGER_AUTO_ORDER_SHOP_LIMIT = '2'
process.env.SEPAY_WEBHOOK_SECRET = ''

const { createShop, createUser, dbAvailable, dropShops, pool } = await import('../test-support/db.js')
const { env } = await import('../src/config/env.js')
const { encryptSecret } = await import('../src/lib/secrets.js')
const { setMockReplies } = await import('../src/services/ai/mock.js')
const { runToolLoop } = await import('../src/services/ai/toolLoop.js')
const { answerCustomer } = await import('../src/services/messenger/bot.service.js')
const { approveDraft } = await import('../src/services/messenger/send.service.js')
const { changeReplyMode, getReplyMode } = await import('../src/services/messenger/reply-mode.service.js')
const { approveOrderRequest, listOrderRequests, rejectOrderRequest } = await import('../src/services/orders/order-request.service.js')
const { reconcilePayment } = await import('../src/services/payments/reconcile.service.js')
const { createApp } = await import('../src/app.js')
const { getConversations } = await import('../src/services/messenger/inbox.service.js')
const { pendingSummary } = await import('../src/repositories/orders/orderRequest.repository.js')
const { orderRequestNotice } = await import('../src/services/assistant/proactiveRules.js')
const customers = await import('../src/repositories/messenger/customer.repository.js')
const conversations = await import('../src/repositories/messenger/conversation.repository.js')
const messages = await import('../src/repositories/messenger/message.repository.js')

let ready
const localFetch = globalThis.fetch
before(async () => { ready = await dbAvailable() })
after(() => pool.end())

const dbTest = (name, run) => test(name, async (t) => {
  if (!ready) return t.skip('PostgreSQL không truy cập được')
  return run(t)
})

async function makeShop(t, extra = {}) {
  const shop = await createShop('Messenger đặt hàng', {
    fb_page_id: randomUUID(), fb_page_token: encryptSecret(randomUUID()), bank_code: 'MB',
    bank_account_number: String(randomInt(10 ** 9, 10 ** 10)), bank_account_name: 'SHOP THU',
    dispatch_province: 'TP. Hồ Chí Minh', sepay_webhook_secret: encryptSecret(randomUUID()), ...extra,
  })
  t.after(() => dropShops(shop.id))
  const { rows } = await pool.query(
    `INSERT INTO products (shop_id, name, price, cost, stock, variants)
     VALUES ($1, 'Áo thun trắng', 150000, 80000, 5, '{"size":["M","L"],"color":["trắng"]}') RETURNING id`,
    [shop.id],
  )
  const user = await createUser(shop.id, `${randomUUID()}@example.invalid`)
  return { ...shop, productId: rows[0].id, userId: user.id, owner: { shopId: shop.id, userId: user.id } }
}

function mockMeta(t, respond = () => Response.json({ message_id: randomUUID() })) {
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (new URL(url).hostname !== 'graph.facebook.com') return localFetch(url, init)
    const { message } = JSON.parse(init.body)
    sent.push(message)
    return respond(message)
  })
  return sent
}

async function say(shop, text, { psid = randomUUID(), createdAt } = {}) {
  const customer = await customers.upsertByPsid(shop.id, { psid })
  const conversation = await conversations.ensureForCustomer(shop.id, customer.id)
  const inboundMid = randomUUID()
  await messages.createAt(shop.id, { conversationId: conversation.id, mid: inboundMid, role: 'user', content: text, createdAt, messengerPageId: shop.fb_page_id })
  return { psid, customerId: customer.id, conversationId: conversation.id, inboundMid }
}

const call = (name, input = {}) => ({ tool_calls: [{ id: randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(input) } }] })
const quoteCall = (shop, patch = {}) => call('quote_order', {
  items: [{ productId: shop.productId, quantity: 2, size: 'L', color: 'trắng' }],
  recipientName: 'Minh Anh', phone: '0912 345 678', address: '12 Phố Huế', province: 'Hà Nội', ...patch,
})
const MODEL_TEXT = 'Shop đã tạo đơn, bạn chuyển 1.000 ₫ nhé.'

async function turn(shop, chat, ...replies) {
  setMockReplies([...replies, { content: MODEL_TEXT }])
  return answerCustomer({ shopId: shop.id, psid: chat.psid, conversationId: chat.conversationId, inboundMid: chat.inboundMid })
}

const ask = async (shop, patch, options) => {
  const chat = await say(shop, 'Shop lên đơn cho em 2 áo size L màu trắng, giao về 12 Phố Huế, Hà Nội, sđt 0912345678', options)
  return { chat, result: await turn(shop, chat, quoteCall(shop, patch)) }
}
// "Được" is not a plain agreement, so these turns go through the model and its create_order call.
const agree = async (shop, psid) => {
  const chat = await say(shop, 'Được, lấy cho mình nhé', { psid })
  return { chat, result: await turn(shop, chat, call('create_order')) }
}

const rows = async (table, shop) => (await pool.query(`SELECT * FROM ${table} WHERE shop_id = $1 ORDER BY created_at, id`, [shop.id])).rows
const isPaused = async (chat) => (await pool.query('SELECT ai_paused FROM conversations WHERE id = $1', [chat.conversationId])).rows[0].ai_paused

dbTest('cách 1: báo giá, khách đồng ý, tạo đúng một đơn, gửi tin thanh toán rồi QR, SePay chuyển sang PAID', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  const sent = mockMeta(t)
  const { chat, result } = await ask(shop)
  assert.equal(result.delivery.status, 'SENT')
  assert.equal(sent.length, 1)
  for (const line of ['Áo thun trắng (size L, màu trắng): 2 × 150.000 ₫', 'Phí giao hàng giả lập: 45.000 ₫', 'Tổng cộng: 345.000 ₫']) {
    assert.ok(sent[0].text.includes(line), line)
  }
  assert.ok(!sent[0].text.includes('1.000 ₫\n'))
  assert.equal((await rows('orders', shop)).length, 0)

  const confirmed = await agree(shop, chat.psid)
  assert.equal(confirmed.result.reason, 'order_created')
  const [order] = await rows('orders', shop)
  assert.deepEqual(
    [order.status, Number(order.subtotal), Number(order.shipping_fee), Number(order.total), order.shipping_zone, order.shipping_fee_version, order.shipping_phone],
    ['AWAITING_PAYMENT', 300000, 45000, 345000, 'Z4', 'mock-v1', '0912345678'],
  )
  const minutes = (order.expires_at - Date.now()) / 60000
  assert.ok(minutes > 28 && minutes <= 30)
  const items = (await pool.query('SELECT variant, quantity, unit_price FROM order_items WHERE order_id = $1', [order.id])).rows
  assert.deepEqual(items.map((item) => [item.variant, item.quantity, Number(item.unit_price)]), [[{ size: 'L', color: 'trắng' }, 2, 150000]])

  assert.equal(sent.length, 3)
  assert.ok(sent[1].text.includes(order.payment_code) && sent[1].text.includes(shop.bank_account_number))
  const qr = new URL(sent[2].attachment.payload.url)
  assert.equal(qr.hostname, 'img.vietqr.io')
  assert.deepEqual([qr.searchParams.get('amount'), qr.searchParams.get('addInfo')], ['345000', order.payment_code])
  assert.ok(!sent.some((message) => message.text === MODEL_TEXT), 'the model text never reaches the customer')
  const outbox = await rows('messenger_outbox', shop)
  assert.deepEqual(outbox.map((row) => [row.source, row.status]), [['order', 'SENT'], ['order', 'SENT'], ['order', 'SENT']])

  await agree(shop, chat.psid)
  assert.equal((await rows('orders', shop)).length, 1)

  const paid = await reconcilePayment({ shopId: shop.id, payload: {
    id: randomInt(1, 2 ** 31), transferType: 'in', transferAmount: 345000, accountNumber: shop.bank_account_number, code: order.payment_code,
  } })
  assert.equal(paid.outcome, 'PAID')
  assert.equal((await pool.query('SELECT stock FROM products WHERE id = $1', [shop.productId])).rows[0].stock, 3)
})

dbTest('cách 2: không nhắn gì khi chờ; duyệt hai lần chỉ ra một đơn và một lượt gửi', async (t) => {
  const shop = await makeShop(t, { messenger_auto_send: true, messenger_auto_send_payment: true })
  const sent = mockMeta(t)
  const { chat } = await ask(shop)
  const confirmed = await agree(shop, chat.psid)
  assert.equal(confirmed.result.reason, 'order_pending')
  assert.equal(sent.length, 1, 'only the quote')
  assert.equal((await rows('orders', shop)).length, 0)
  assert.ok(!(await rows('messenger_outbox', shop)).some((row) => row.status === 'DRAFT'))
  const [pending] = await listOrderRequests(shop.id, chat.conversationId)
  assert.deepEqual([pending.status, pending.total, pending.shippingFee], ['PENDING', 345000, 45000])

  const approved = await Promise.all([approveOrderRequest(shop.owner, pending.id), approveOrderRequest(shop.owner, pending.id)])
  assert.equal((await rows('orders', shop)).length, 1)
  assert.equal(sent.length, 3)
  assert.ok(sent[2].attachment)
  assert.equal(approved[0].request.orderId, approved[1].request.orderId)
  assert.equal((await approveOrderRequest(shop.owner, pending.id)).request.status, 'ORDERED')
  assert.equal(sent.length, 3)
  await assert.rejects(rejectOrderRequest(shop.owner, pending.id), { code: 'CONFLICT' })
})

dbTest('từ chối không tạo đơn, không nhắn khách; shop khác không thấy yêu cầu', async (t) => {
  const shop = await makeShop(t, { messenger_auto_send: true, messenger_auto_send_payment: true })
  const other = await makeShop(t)
  const sent = mockMeta(t)
  const { chat } = await ask(shop)
  await agree(shop, chat.psid)
  const [pending] = await listOrderRequests(shop.id, chat.conversationId)
  await assert.rejects(approveOrderRequest(other.owner, pending.id), { code: 'NOT_FOUND' })
  await assert.rejects(rejectOrderRequest(other.owner, pending.id), { code: 'NOT_FOUND' })
  await assert.rejects(listOrderRequests(other.id, chat.conversationId), { code: 'NOT_FOUND' })
  assert.equal((await rejectOrderRequest(shop.owner, pending.id)).request.status, 'REJECTED')
  await assert.rejects(approveOrderRequest(shop.owner, pending.id), { code: 'CONFLICT' })
  assert.equal((await rows('orders', shop)).length, 0)
  assert.equal(sent.length, 1)
})

dbTest('không tạo đơn khi khách chưa thấy báo giá: cùng lượt, còn là nháp, hoặc bị sửa', async (t) => {
  const shop = await makeShop(t)
  const sent = mockMeta(t)
  const chat = await say(shop, 'Lên đơn 2 áo size L trắng, 12 Phố Huế, Hà Nội, 0912345678')
  const sameTurn = await turn(shop, chat, quoteCall(shop), call('create_order'))
  assert.equal(sameTurn.draft.status, 'DRAFT')
  assert.equal(sent.length, 0, 'switches off: the quote waits for the owner')

  const early = await agree(shop, chat.psid)
  assert.equal((await rows('order_requests', shop))[0].status, 'QUOTED')
  assert.equal(early.result.draft.content, MODEL_TEXT)

  // The owner edits the quote before sending it: the customer saw something else.
  const again = await ask(shop, {}, { psid: chat.psid })
  await approveDraft(shop.id, again.result.draft.id, { ownerId: shop.userId, content: 'Tổng đơn là 100.000 ₫ nhé.' })
  await agree(shop, chat.psid)
  assert.ok(!(await rows('order_requests', shop)).some((row) => ['PENDING', 'ORDERED'].includes(row.status)))

  const third = await ask(shop, {}, { psid: chat.psid })
  await approveDraft(shop.id, third.result.draft.id, { ownerId: shop.userId })
  assert.equal((await agree(shop, chat.psid)).result.reason, 'order_pending')
  assert.equal((await rows('orders', shop)).length, 0)
})

dbTest('giá đổi sau báo giá: không tạo đơn, gửi báo giá mới', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  const sent = mockMeta(t)
  const { chat } = await ask(shop)
  await pool.query('UPDATE products SET price = 180000 WHERE id = $1', [shop.productId])
  await agree(shop, chat.psid)
  assert.equal((await rows('orders', shop)).length, 0)
  assert.ok(sent[1].text.includes('Tổng cộng: 405.000 ₫'))
  assert.deepEqual((await rows('order_requests', shop)).map((row) => row.status), ['SUPERSEDED', 'QUOTED'])
  assert.equal((await agree(shop, chat.psid)).result.reason, 'order_created')
})

dbTest('hỏi lại khi thiếu size, thiếu tỉnh, tỉnh cũ, tỉnh khách chưa nói, hoặc không đủ hàng', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  const sent = mockMeta(t)
  for (const [text, patch, expected] of [
    ['Lấy 1 áo, giao Hà Nội', { items: [{ productId: shop.productId, quantity: 1 }] }, 'size: M, L'],
    ['Giao Hà Nội', { province: undefined }, 'tỉnh, thành phố nhận hàng (ví dụ:'],
    ['Giao về Bình Dương', { address: '12 Lê Lợi, Bình Dương', province: 'Bình Dương' }, 'bạn nhận hàng ở TP. Hồ Chí Minh đúng không'],
    ['Giao 12 Lê Lợi nhé', { address: '12 Lê Lợi', province: 'Đà Nẵng' }, 'tỉnh, thành phố nhận hàng (ví dụ:'],
    ['Giao 12 Lê Lợi nha', { address: '12 Lê Lợi, Đà Nẵng', province: 'Đà Nẵng' }, 'tỉnh, thành phố nhận hàng (ví dụ:'],
    ['Giao Hà Nội', { phone: '123' }, 'số điện thoại'],
    ['Giao Hà Nội', { items: [{ productId: shop.productId, quantity: 6, size: 'M', color: 'trắng' }] }, 'chỉ còn 5'],
  ]) {
    const chat = await say(shop, text)
    await turn(shop, chat, quoteCall(shop, patch))
    assert.ok(sent.at(-1).text.includes(expected), `${expected}: ${sent.at(-1).text}`)
  }
  assert.equal((await rows('order_requests', shop)).length, 0)
})

dbTest('địa danh trùng nhiều tỉnh: liệt kê để khách chọn, "Đúng" không xác nhận gì', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  const sent = mockMeta(t)
  const first = await say(shop, 'Lấy 2 áo size L trắng, giao phường Long Bình, sđt 0912345678, tên Minh Anh')
  await turn(shop, first, quoteCall(shop, { address: 'phường Long Bình', province: undefined }))
  assert.ok(sent.at(-1).text.includes('Cần Thơ') && sent.at(-1).text.includes('Đồng Nai') && sent.at(-1).text.includes('TP. Hồ Chí Minh'))
  assert.equal((await pool.query('SELECT asked_province FROM order_carts WHERE shop_id = $1', [shop.id])).rows[0].asked_province, null)

  const chosen = await say(shop, 'Đồng Nai nhé', { psid: first.psid })
  await turn(shop, chosen, quoteCall(shop, { address: 'phường Long Bình', province: 'Đồng Nai' }))
  assert.ok(sent.at(-1).text.startsWith('Shop gửi bạn thông tin đơn để kiểm tra:'))
  assert.ok(sent.at(-1).text.includes('phường Long Bình, Đồng Nai'))
})

dbTest('thiếu điều kiện hoặc quá 20 món: không tạo gì, chuyển chủ shop', async (t) => {
  const sent = mockMeta(t)
  for (const [extra, patch] of [
    [{ sepay_webhook_secret: null }, {}], [{ dispatch_province: null }, {}], [{ bank_account_number: null }, {}],
    [{}, { items: [{ quantity: 21, size: 'L', color: 'trắng' }] }],
  ]) {
    const shop = await makeShop(t, { messenger_auto_order: true, ...extra })
    if (patch.items) patch.items[0].productId = shop.productId
    const { chat, result } = await ask(shop, patch)
    assert.equal(await isPaused(chat), true)
    assert.equal(result.draft.status, 'DRAFT')
    assert.ok(result.draft.content.includes('Chủ shop sẽ kiểm tra'))
    assert.equal((await rows('order_requests', shop)).length, 0)
  }
  assert.equal(sent.length, 0)
})

dbTest('quá hạn mức đơn tự động trong ngày thì chờ duyệt; đơn chờ trả tiền chặn đơn thứ hai', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  const sent = mockMeta(t)
  await pool.query('UPDATE products SET stock = 100 WHERE id = $1', [shop.productId])
  const reasons = []
  let first
  for (let index = 0; index < 3; index += 1) {
    const { chat } = await ask(shop)
    first ??= chat
    reasons.push((await agree(shop, chat.psid)).result.reason)
  }
  assert.deepEqual(reasons, ['order_created', 'order_created', 'order_pending'])
  await ask(shop, {}, { psid: first.psid })
  assert.ok(sent.at(-1).text.includes('chờ thanh toán'))
  assert.equal((await rows('orders', shop)).length, 2)
})

dbTest('duyệt sau 24 giờ hoặc khi giá đổi thì không tạo đơn', async (t) => {
  const shop = await makeShop(t, { messenger_auto_send: true, messenger_auto_send_payment: true })
  mockMeta(t)
  const { chat } = await ask(shop)
  await agree(shop, chat.psid)
  const [pending] = await listOrderRequests(shop.id, chat.conversationId)
  await pool.query('UPDATE products SET price = 1000 WHERE id = $1', [shop.productId])
  await assert.rejects(approveOrderRequest(shop.owner, pending.id), { code: 'CONFLICT' })
  await pool.query('UPDATE products SET price = 150000 WHERE id = $1', [shop.productId])
  await pool.query("UPDATE messages SET created_at = created_at - interval '25 hours' WHERE conversation_id = $1", [chat.conversationId])
  await assert.rejects(approveOrderRequest(shop.owner, pending.id), { code: 'MESSENGER_WINDOW_CLOSED' })
  assert.equal((await rows('orders', shop)).length, 0)
})

dbTest('tin thanh toán gửi lỗi: đơn vẫn còn, QR chờ lại; AI lỗi sau khi tạo đơn vẫn gửi đủ', async (t) => {
  const failing = await makeShop(t, { messenger_auto_order: true })
  let fail = false
  const sent = mockMeta(t, () => (fail
    ? Response.json({ error: { code: 551 } }, { status: 400 })
    : Response.json({ message_id: randomUUID() })))
  const { chat } = await ask(failing)
  fail = true
  const { result } = await agree(failing, chat.psid)
  assert.deepEqual(result.deliveries.map((delivery) => delivery.status), ['FAILED'])
  assert.equal(sent.length, 2)
  assert.equal((await rows('orders', failing)).length, 1)
  assert.deepEqual((await rows('messenger_outbox', failing)).map((row) => row.status), ['SENT', 'FAILED', 'APPROVED'])

  fail = false
  const shop = await makeShop(t, { messenger_auto_order: true })
  const next = await ask(shop)
  const confirm = await say(shop, 'Đồng ý', { psid: next.chat.psid })
  let round = 0
  const crashing = (options) => runToolLoop({ ...options, chat: async () => {
    round += 1
    if (round > 1) throw new Error('offline')
    return { message: { role: 'assistant', content: null, ...call('create_order') } }
  } })
  const outcome = await answerCustomer({ shopId: shop.id, ...confirm, runAi: crashing })
  assert.equal(outcome.reason, 'order_created')
  assert.deepEqual(outcome.deliveries.map((delivery) => delivery.status), ['SENT', 'SENT'])
})

dbTest('bật cờ máy chủ thì bot có công cụ đặt đơn và lời nhắc đặt đơn', async (t) => {
  const shop = await makeShop(t)
  mockMeta(t)
  const chat = await say(shop, 'Chào shop')
  let seen
  await answerCustomer({ shopId: shop.id, ...chat, runAi: async (options) => {
    seen = { tools: options.tools.map((tool) => tool.name), system: options.messages[0].content }
    return { text: 'Chào bạn.', toolCalls: [], stopReason: 'answer' }
  } })
  assert.ok(seen.tools.includes('quote_order') && seen.tools.includes('create_order'))
  assert.ok(seen.system.includes('`quote_order`') && !seen.system.includes('Không tạo đơn'))
})

dbTest('công tắc tự động tạo đơn: cần đủ điều kiện và mật khẩu để bật, tắt không cần, có nhật ký', async (t) => {
  const shop = await makeShop(t, { sepay_webhook_secret: null })
  const password = randomUUID()
  await pool.query('UPDATE users SET password_hash = $2 WHERE id = $1', [shop.userId, await bcrypt.hash(password, 4)])
  const base = { autoSend: false, autoSendPayment: false }
  await assert.rejects(changeReplyMode(shop.owner, { ...base, autoOrder: true, password }), { code: 'BAD_REQUEST' })
  await pool.query('UPDATE shops SET sepay_webhook_secret = $2 WHERE id = $1', [shop.id, encryptSecret(randomUUID())])
  await assert.rejects(changeReplyMode(shop.owner, { ...base, autoOrder: true }), { code: 'BAD_REQUEST' })
  assert.equal((await changeReplyMode(shop.owner, { ...base, autoOrder: true, password })).autoOrder, true)
  // A request without the field keeps the switch.
  assert.equal((await changeReplyMode(shop.owner, base)).autoOrder, true)
  assert.equal((await changeReplyMode(shop.owner, { ...base, autoOrder: false })).autoOrder, false)
  const view = await getReplyMode(shop.id)
  assert.deepEqual([view.autoOrder, view.orderingServerEnabled, view.orderingMissing], [false, true, []])
  assert.ok(!JSON.stringify(view).includes('v1:'), 'the encrypted secret is never returned')
  const audit = await rows('messenger_reply_mode_audit', shop)
  assert.deepEqual(audit.map((row) => [row.auto_order_before, row.auto_order_after]), [[false, true], [true, false]])
})

dbTest('API duyệt cần đăng nhập và chỉ trong shop của mình', async (t) => {
  const shop = await makeShop(t, { messenger_auto_send: true, messenger_auto_send_payment: true })
  const other = await makeShop(t)
  mockMeta(t)
  const server = createApp().listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const { chat } = await ask(shop)
  await agree(shop, chat.psid)
  const request = async (path, owner, method = 'GET') => {
    const headers = owner ? { Authorization: `Bearer ${jwt.sign({ shopId: owner.id }, env.JWT_SECRET, { subject: owner.userId })}` } : {}
    const response = await localFetch(`http://127.0.0.1:${server.address().port}/api/messenger${path}`, { method, headers })
    return { status: response.status, body: await response.json() }
  }
  const list = await request(`/conversations/${chat.conversationId}/order-requests`, shop)
  assert.equal(list.status, 200)
  const path = `/order-requests/${list.body.items[0].id}/approve`
  assert.equal((await request(path, null, 'POST')).status, 401)
  assert.equal((await request(path, other, 'POST')).status, 404)
  const approved = await request(path, shop, 'POST')
  assert.equal(approved.status, 200)
  assert.deepEqual([approved.body.request.status, approved.body.deliveries.map((item) => item.status)], ['ORDERED', ['SENT', 'SENT']])
})

dbTest('hộp thư và thông báo chủ động đếm đơn chờ xác nhận của đúng shop', async (t) => {
  const shop = await makeShop(t, { messenger_auto_send: true, messenger_auto_send_payment: true })
  const other = await makeShop(t)
  mockMeta(t)
  const { chat } = await ask(shop)
  const waiting = async () => (await getConversations(shop.id)).find((item) => item.id === chat.conversationId).pendingOrders
  assert.equal(await waiting(), 0, 'a quote alone is not a request')
  await agree(shop, chat.psid)
  assert.equal(await waiting(), 1)
  const notice = orderRequestNotice(await pendingSummary(shop.id), { now: new Date() })
  assert.deepEqual([notice.rule, notice.headline, notice.target.page], ['order_request', 'Có 1 đơn chờ bạn xác nhận', 'messenger'])
  assert.equal(await pendingSummary(other.id), null)
  const [pending] = await listOrderRequests(shop.id, chat.conversationId)
  await rejectOrderRequest(shop.owner, pending.id)
  assert.equal(await waiting(), 0)
  assert.equal(orderRequestNotice(await pendingSummary(shop.id), { now: new Date() }), null)
})

dbTest('khách nhắn "Đồng ý": máy chủ tạo đơn mà không gọi mô hình, kể cả khi mô hình trả rỗng', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  const sent = mockMeta(t)
  const { chat } = await ask(shop)
  const confirm = await say(shop, 'Ok đồng ý', { psid: chat.psid })
  let modelCalls = 0
  let refunded = 0
  const result = await answerCustomer({ shopId: shop.id, ...confirm,
    reservation: { commit: () => assert.fail('no model turn to charge'), refund: () => { refunded += 1 } },
    runAi: async () => { modelCalls += 1; return { text: '', toolCalls: [], stopReason: 'answer' } } })
  assert.deepEqual([result.reason, modelCalls, refunded], ['order_created', 0, 1])
  assert.equal((await rows('orders', shop)).length, 1)
  assert.equal(sent.length, 3)
})

dbTest('"Đồng ý" khi chờ duyệt thành yêu cầu chờ; không có báo giá hoặc báo giá chưa gửi thì để mô hình trả lời', async (t) => {
  const manual = await makeShop(t, { messenger_auto_send: true, messenger_auto_send_payment: true })
  mockMeta(t)
  const { chat } = await ask(manual)
  const confirm = await say(manual, 'Đồng ý', { psid: chat.psid })
  assert.equal((await turn(manual, confirm)).reason, 'order_pending')
  assert.equal((await listOrderRequests(manual.id, chat.conversationId))[0].status, 'PENDING')

  const idle = await makeShop(t, { messenger_auto_order: true })
  const nothing = await say(idle, 'Đồng ý')
  const answered = await turn(idle, nothing)
  assert.equal(answered.draft.content, MODEL_TEXT)
  assert.equal(await isPaused(nothing), false)

  const moved = await makeShop(t, { messenger_auto_order: true })
  const quoted = await ask(moved)
  await messages.create(moved.id, { conversationId: quoted.chat.conversationId, mid: randomUUID(), role: 'assistant', content: 'Bạn muốn xem thêm áo khoác không?' })
  const other = await say(moved, 'Đồng ý', { psid: quoted.chat.psid })
  assert.equal((await turn(moved, other)).draft.content, MODEL_TEXT)
  assert.equal((await rows('orders', moved)).length, 0)

  const drafts = await makeShop(t)
  const unsent = await ask(drafts)
  const early = await say(drafts, 'Đồng ý', { psid: unsent.chat.psid })
  assert.equal((await turn(drafts, early)).draft.content, MODEL_TEXT)
  assert.equal((await rows('orders', drafts)).length, 0)
})

const switchBank = async (shop) => {
  const account = String(randomInt(10 ** 9, 10 ** 10))
  await pool.query("UPDATE shops SET bank_code = 'VCB', bank_account_number = $2, bank_account_name = 'CHU MOI' WHERE id = $1", [shop.id, account])
  return account
}

/** What the model would read on the customer's next message. */
async function modelContext(shop, psid, text) {
  const chat = await say(shop, text, { psid })
  let seen
  await answerCustomer({ shopId: shop.id, ...chat, runAi: async (options) => {
    seen = JSON.stringify(options.messages)
    return { text: 'Chào bạn.', toolCalls: [], stopReason: 'answer' }
  } })
  return seen
}

dbTest('đổi ngân hàng: mô hình không đọc được tài khoản trong tin chuyển khoản cũ', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  mockMeta(t)
  const { chat } = await ask(shop)
  await agree(shop, chat.psid)
  const [order] = await rows('orders', shop)
  await switchBank(shop)
  const context = await modelContext(shop, chat.psid, 'Cho mình xin lại thông tin thanh toán')
  assert.ok(!context.includes(shop.bank_account_number), 'old account number leaked to the model')
  assert.ok(!context.includes('SHOP THU'), 'old account name leaked to the model')
  assert.ok(context.includes(order.payment_code), 'the model still knows which order was sent')
})

dbTest('khách xin gửi lại: máy chủ gửi tin chuyển khoản và QR theo ngân hàng hiện tại, không tạo thêm đơn', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  const sent = mockMeta(t)
  const { chat } = await ask(shop)
  await agree(shop, chat.psid)
  const [order] = await rows('orders', shop)
  const account = await switchBank(shop)
  const again = await say(shop, 'Gửi lại mã QR giúp mình', { psid: chat.psid })
  const result = await turn(shop, again, call('resend_payment_info'))
  assert.equal(result.reason, 'payment_resent')
  assert.equal((await rows('orders', shop)).length, 1)
  const [text, qr] = sent.slice(-2)
  for (const part of [order.payment_code, 'VCB', account, 'CHU MOI', 'bỏ qua mã QR cũ']) assert.ok(text.text.includes(part), part)
  assert.ok(!text.text.includes(shop.bank_account_number))
  const url = new URL(qr.attachment.payload.url)
  assert.ok(url.pathname.includes(`VCB-${account}-`))
  assert.deepEqual([url.searchParams.get('amount'), url.searchParams.get('addInfo')], ['345000', order.payment_code])

  // The same customer message never sends twice.
  const count = sent.length
  await turn(shop, again, call('resend_payment_info'))
  assert.equal(sent.length, count)
})

dbTest('xin gửi lại khi không còn đơn chờ trả tiền thì không gửi thông tin chuyển khoản', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  const sent = mockMeta(t)
  const { chat } = await ask(shop)
  await agree(shop, chat.psid)
  await pool.query("UPDATE orders SET expires_at = now() - interval '1 minute' WHERE shop_id = $1", [shop.id])
  const count = sent.length
  const again = await say(shop, 'Gửi lại mã QR giúp mình', { psid: chat.psid })
  await turn(shop, again, call('resend_payment_info'))
  assert.equal(sent.length, count + 1)
  assert.ok(sent.at(-1).text.includes('không còn đơn nào chờ thanh toán'))
  assert.ok(!sent.at(-1).text.includes(shop.bank_account_number))
})

const noModel = async () => assert.fail('the server answers this itself')
const reply = async (shop, psid, text, runAi = noModel) => {
  const chat = await say(shop, text, { psid })
  return { chat, result: await answerCustomer({ shopId: shop.id, ...chat, runAi }) }
}
/** The real tool loop with a fixed list of model replies; an Error in the list is thrown. */
const scripted = (...replies) => async (options) => runToolLoop({ ...options, chat: async () => {
  const next = replies.shift() ?? { content: 'hết kịch bản' }
  if (next instanceof Error) throw next
  return { message: { role: 'assistant', content: null, ...next } }
} })

dbTest('giỏ tạm giữ thông tin qua các lượt; hỏi xác nhận tỉnh, khách nhắn "Đúng" rồi "Đồng ý" là lên đơn', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  const sent = mockMeta(t)
  const first = await say(shop, 'Lấy 2 áo size L trắng, giao Vinhome Grandpark, Quận 9, sđt 0912345678, tên Minh Anh')
  await turn(shop, first, quoteCall(shop, { address: 'Vinhome Grandpark, Quận 9', province: undefined }))
  assert.ok(sent.at(-1).text.includes('bạn nhận hàng ở TP. Hồ Chí Minh đúng không'))
  assert.equal((await rows('order_requests', shop)).length, 0)

  const confirmed = await reply(shop, first.psid, 'Đúng rồi')
  assert.ok(sent.at(-1).text.startsWith('Shop gửi bạn thông tin đơn để kiểm tra:'))
  assert.ok(sent.at(-1).text.includes('2 × 150.000 ₫') && sent.at(-1).text.includes('Vinhome Grandpark, Quận 9, TP. Hồ Chí Minh'))
  assert.equal(confirmed.result.delivery.status, 'SENT')

  assert.equal((await reply(shop, first.psid, 'Đồng ý')).result.reason, 'order_created')
  const [order] = await rows('orders', shop)
  assert.equal(order.shipping_zone, 'Z1')
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM order_carts WHERE shop_id = $1', [shop.id])).rows[0].n, 0)
})

dbTest('mô hình được cho trạng thái đơn, không có số điện thoại hay địa chỉ, và chỉ cần truyền phần mới', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  const sent = mockMeta(t)
  const first = await say(shop, 'Lấy 2 áo size L trắng, sđt 0912345678, địa chỉ 12 Phố Huế, tên Minh Anh')
  await turn(shop, first, quoteCall(shop, { province: undefined }))
  assert.ok(sent.at(-1).text.includes('tỉnh, thành phố nhận hàng'))

  let system
  const run = scripted(call('quote_order', { province: 'Hà Nội' }), { content: 'xong' })
  await reply(shop, first.psid, 'Mình ở Hà Nội', async (options) => {
    system = options.messages[0].content
    return run(options)
  })
  for (const part of ['2 × Áo thun trắng', shop.productId, 'size: L', 'Còn thiếu: tỉnh, thành phố đã xác minh']) assert.ok(system.includes(part), part)
  assert.ok(!system.includes('0912345678') && !system.includes('Phố Huế'), 'no phone or address in the system prompt')
  assert.ok(sent.at(-1).text.includes('Tổng cộng: 345.000 ₫') && sent.at(-1).text.includes('0912345678'))
})

dbTest('"Đúng" trả lời câu khác thì không điền tỉnh', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  mockMeta(t)
  const first = await say(shop, 'Lấy 2 áo size L trắng, giao Quận 9')
  await turn(shop, first, quoteCall(shop, { address: 'Quận 9', province: undefined }))
  await messages.create(shop.id, { conversationId: first.conversationId, mid: randomUUID(), role: 'assistant', content: 'Bạn muốn xem thêm áo khoác không?' })
  const answer = await say(shop, 'Đúng', { psid: first.psid })
  assert.equal((await turn(shop, answer)).draft.content, MODEL_TEXT)
  assert.equal((await rows('order_requests', shop)).length, 0)
})

const FAKE = 'Báo giá cho đơn mới:\n- Tổng cộng: 210.000 ₫\nBạn nhắn "Đồng ý" để đặt đơn nhé!'

dbTest('báo giá giả: yêu cầu gọi lại công cụ; mô hình sửa thì gửi báo giá thật', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  const sent = mockMeta(t)
  const chat = await say(shop, 'Lấy 2 áo size L trắng giao 12 Phố Huế, Hà Nội, 0912345678')
  const result = await answerCustomer({ shopId: shop.id, ...chat, runAi: scripted({ content: FAKE }, quoteCall(shop), { content: 'xong' }) })
  assert.equal(result.delivery.status, 'SENT')
  assert.ok(sent.at(-1).text.startsWith('Shop gửi bạn thông tin đơn để kiểm tra:'))
  assert.ok(!(await rows('messenger_outbox', shop)).some((row) => row.content.includes('210.000')))
})

dbTest('báo giá giả hai lần, lượt sau lỗi, hoặc sau khi chuyển chủ shop: không bản nháp nào chứa nó', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  const sent = mockMeta(t)
  const noFake = async () => assert.ok(!(await rows('messenger_outbox', shop)).some((row) => row.content.includes('210.000')))

  const chat = await say(shop, 'Đặt cho mình 1 áo')
  const result = await answerCustomer({ shopId: shop.id, ...chat, runAi: scripted({ content: FAKE }, { content: FAKE }) })
  assert.ok(result.draft.content.includes('Chủ shop sẽ kiểm tra'))
  assert.equal(await isPaused(chat), true)
  const [draft] = await rows('messenger_outbox', shop)
  assert.deepEqual([draft.status, draft.failure_reason], ['DRAFT', 'MODEL_ORDER_TEXT'])
  await noFake()

  const crashed = await say(shop, 'Đặt cho mình 1 áo')
  const fallback = await answerCustomer({ shopId: shop.id, ...crashed, runAi: scripted({ content: FAKE }, new Error('offline')) })
  assert.equal(fallback.draft.status, 'DRAFT')
  await noFake()

  const handed = await say(shop, 'Đặt cho mình 1 áo')
  await answerCustomer({ shopId: shop.id, ...handed, runAi: scripted(call('handover_to_human', { reason: 'cần chủ shop' }), { content: FAKE }) })
  await noFake()
  assert.equal(sent.length, 0)
})

dbTest('lịch sử gửi cho mô hình không còn báo giá cũ để chép', async (t) => {
  const shop = await makeShop(t, { messenger_auto_order: true })
  mockMeta(t)
  const { chat } = await ask(shop)
  let history
  await reply(shop, chat.psid, 'Cho mình hỏi thêm', async (options) => {
    history = JSON.stringify(options.messages.slice(1))
    return { text: 'Dạ bạn hỏi nhé.', toolCalls: [], stopReason: 'answer' }
  })
  assert.ok(!history.includes('Shop gửi bạn thông tin đơn') && history.includes('[Shop đã gửi báo giá.'))
})
