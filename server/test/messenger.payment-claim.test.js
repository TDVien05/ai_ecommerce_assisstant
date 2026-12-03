// A customer says they have paid: the order decides the answer, a screenshot only ever opens a case
// for the owner, and only the bank moves an order to PAID. Runs against PostgreSQL; Meta and the
// model are faked.
import assert from 'node:assert/strict'
import { randomInt, randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'

process.env.NODE_ENV = 'test'
process.env.LOG_LEVEL = 'fatal'
process.env.JWT_SECRET = randomUUID()
process.env.APP_ENCRYPTION_KEY = randomUUID()
process.env.AI_MOCK = 'true'
process.env.AI_MOCK_SCRIPT = ''
process.env.PROACTIVE_ENABLED = 'false'
process.env.MESSENGER_AUTO_SEND_ENABLED = 'true'
process.env.MESSENGER_AUTO_ORDER_ENABLED = 'true'

const { createShop, dbAvailable, dropShops, pool } = await import('../test-support/db.js')
const { encryptSecret } = await import('../src/lib/secrets.js')
const { setMockReplies } = await import('../src/services/ai/mock.js')
const { answerCustomer } = await import('../src/services/messenger/bot.service.js')
const { reconcilePayment } = await import('../src/services/payments/reconcile.service.js')
const { isPaymentClaim, asksIfReceived } = await import('../src/services/payments/payment-claim.service.js')
const { assessReceipt } = await import('../src/services/payments/receipt.service.js')
const { downloadImage, isMessengerFileUrl, MAX_IMAGE_BYTES } = await import('../src/services/payments/receipt-image.js')
const { getOrderDetail } = await import('../src/services/orders/order.service.js')
const { dismissAlert, getAlert, listAlerts } = await import('../src/services/alerts/alerts.service.js')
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

test('nhận ra lời báo đã chuyển khoản, không nhầm câu hỏi hay câu phủ định', () => {
  for (const text of ['Em chuyển khoản rồi á shop ơi', 'mình ck rồi nha', 'Đã thanh toán', 'chuyển khoản xong rồi', 'e chuyển tiền cho shop rồi', 'em ck rồi mà chưa thấy shop xác nhận', 'em chuyển khoản rồi, shop check giúp em được không ạ?']) {
    assert.ok(isPaymentClaim(text), text)
  }
  for (const text of ['shop có nhận chuyển khoản không', 'mình chưa chuyển khoản', 'chuyển khoản rồi mới giao hả?', 'mình chuyển nhà rồi', 'cho mình 2 áo', null]) {
    assert.ok(!isPaymentClaim(text), String(text))
  }
  assert.ok(asksIfReceived('shop nhận được tiền chuyển khoản chưa'))
  for (const text of ['mình chưa chuyển khoản, đơn còn hạn không', 'shop gửi lại thông tin chuyển khoản giúp em']) {
    assert.ok(!asksIfReceived(text), text)
  }
})

test('chỉ tải ảnh từ máy chủ file của Meta', async (t) => {
  assert.ok(isMessengerFileUrl('https://scontent.xx.fbcdn.net/v/a.jpg?x=1'))
  for (const url of ['http://scontent.xx.fbcdn.net/a.jpg', 'https://fbcdn.net.example.com/a.jpg', 'https://127.0.0.1/a.jpg', 'https://u@a.fbcdn.net/a.jpg', 'not a url']) {
    assert.ok(!isMessengerFileUrl(url), url)
  }
  const replies = [
    new Response('<html>', { headers: { 'content-type': 'text/html' } }),
    new Response(new Uint8Array(MAX_IMAGE_BYTES + 1), { headers: { 'content-type': 'image/png' } }),
    new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } }),
  ]
  t.mock.method(globalThis, 'fetch', async () => replies.shift())
  const url = 'https://scontent.xx.fbcdn.net/a.png'
  assert.equal(await downloadImage(url), null)
  assert.equal(await downloadImage(url), null)
  assert.equal(await downloadImage(url), 'data:image/png;base64,AQID')
})

const order = { total: '345000', payment_code: 'DHABC123', created_at: new Date('2026-12-01T08:00:00Z') }
const receipt = (patch = {}) => ({ isReceipt: true, successful: true, amount: 345000, receiverAccount: '0123456789', note: 'DHABC123 chuyen tien', time: '2026-12-01T15:05', editSigns: [], ...patch })

test('đối chiếu ảnh: khớp vẫn phải kiểm tra, lệch là rủi ro cao', () => {
  const check = (patch) => assessReceipt(receipt(patch), { order, accountNumber: '0123456789' })
  assert.equal(check().level, 'mid')
  assert.equal(check({ receiverAccount: '012****789' }).level, 'mid')
  for (const patch of [{ amount: 300000 }, { amount: null }, { receiverAccount: '9999999999' }, { receiverAccount: '****' }, { receiverAccount: null },
    { note: 'tien hang' }, { time: '2026-11-30T10:00' }, { successful: false }, { editSigns: ['Phông chữ lệch.'] }]) {
    assert.equal(check(patch).level, 'high', JSON.stringify(patch))
  }
  assert.equal(assessReceipt(null, { order, accountNumber: '0123456789' }).level, 'mid')
})

async function makeShop(t, extra = {}) {
  const shop = await createShop('Khách báo chuyển khoản', {
    fb_page_id: randomUUID(), fb_page_token: encryptSecret(randomUUID()), bank_code: 'MB',
    bank_account_number: String(randomInt(10 ** 9, 10 ** 10)), messenger_auto_order: true, ...extra,
  })
  t.after(async () => {
    // The assistant tables do not cascade from shops.
    for (const table of ['assistant_messages', 'assistant_alerts', 'assistant_threads']) {
      await pool.query(`DELETE FROM ${table} WHERE shop_id = $1`, [shop.id])
    }
    await dropShops(shop.id)
  })
  return shop
}

const IMAGE = 'https://scontent.xx.fbcdn.net/v/receipt.png?token=x'

/** Meta's send API and file host. Returns the messages sent and the number of downloads. */
function mockMeta(t) {
  const log = { sent: [], downloads: 0 }
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const host = new URL(url).hostname
    if (host.endsWith('.fbcdn.net')) {
      log.downloads += 1
      return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } })
    }
    if (host !== 'graph.facebook.com') return localFetch(url, init)
    log.sent.push(JSON.parse(init.body).message.text)
    return Response.json({ message_id: randomUUID() })
  })
  return log
}

async function makeCustomerOrder(shop, { status = 'AWAITING_PAYMENT', total = 345000 } = {}) {
  const psid = randomUUID()
  const customer = await customers.upsertByPsid(shop.id, { psid })
  const conversation = await conversations.ensureForCustomer(shop.id, customer.id)
  const code = `DHCK${randomInt(10 ** 7, 10 ** 8)}`
  const { rows } = await pool.query(
    `INSERT INTO orders (shop_id, customer_id, payment_code, status, subtotal, total, shipping_address, expires_at)
     VALUES ($1, $2, $3, $4, $5, $5, '12 Phố Huế, Hà Nội', now() + interval '30 minutes') RETURNING *`,
    [shop.id, customer.id, code, status, total],
  )
  return { psid, conversationId: conversation.id, order: rows[0] }
}

const MODEL_TEXT = 'Ngân hàng đã xác nhận thanh toán thành công nhé.'

async function turn(shop, chat, text, ...replies) {
  const inboundMid = randomUUID()
  await messages.createAt(shop.id, { conversationId: chat.conversationId, mid: inboundMid, role: 'user', content: text, messengerPageId: shop.fb_page_id })
  setMockReplies(replies.length ? replies : [{ content: MODEL_TEXT }])
  return answerCustomer({ shopId: shop.id, psid: chat.psid, conversationId: chat.conversationId, inboundMid })
}

const seen = (shop, chat, patch = {}) => ({ content: JSON.stringify(receipt({
  receiverAccount: shop.bank_account_number, note: chat.order.payment_code, time: null, ...patch,
})) })
const row = async (sql, ...params) => (await pool.query(sql, params)).rows[0]
const orderRow = (chat) => row('SELECT status, risk_level FROM orders WHERE id = $1', chat.order.id)
const paused = async (chat) => (await row('SELECT ai_paused FROM conversations WHERE id = $1', chat.conversationId)).ai_paused
const checks = async (shop) => (await pool.query('SELECT level, rule FROM fraud_checks WHERE shop_id = $1 ORDER BY created_at', [shop.id])).rows
const sepay = (shop, chat) => reconcilePayment({ shopId: shop.id, payload: {
  id: randomInt(10 ** 8, 10 ** 9), gateway: 'MB', accountNumber: shop.bank_account_number, code: chat.order.payment_code,
  content: chat.order.payment_code, transferType: 'in', transferAmount: Number(chat.order.total), transactionDate: new Date().toISOString(),
} })

dbTest('đơn ngân hàng đã báo tiền: máy chủ tự trả lời xác nhận', async (t) => {
  const shop = await makeShop(t)
  const meta = mockMeta(t)
  const chat = await makeCustomerOrder(shop, { status: 'PAID' })
  const result = await turn(shop, chat, 'Em chuyển khoản rồi á shop ơi')
  assert.equal(result.delivery.status, 'SENT')
  assert.equal(meta.sent.length, 1)
  assert.ok(meta.sent[0].startsWith(`Ngân hàng đã xác nhận thanh toán cho đơn ${chat.order.payment_code} đặt ngày `))
  assert.ok(meta.sent[0].includes('12 Phố Huế'))
  assert.equal(await paused(chat), false)
})

dbTest('chưa có tiền: xin ảnh, đọc ảnh, gắn cờ cho chủ shop; chỉ ngân hàng mới chuyển PAID', async (t) => {
  const shop = await makeShop(t)
  const meta = mockMeta(t)
  const chat = await makeCustomerOrder(shop)
  await turn(shop, chat, 'mình ck rồi nha')
  assert.ok(meta.sent[0].includes('chưa nhận được thông báo tiền về') && meta.sent[0].includes('ảnh chụp'))
  assert.equal(meta.downloads, 0)

  await turn(shop, chat, `[image] ${IMAGE}`, seen(shop, chat, { amount: 1000 }))
  assert.equal(meta.downloads, 1)
  assert.ok(meta.sent[1].includes('chủ shop sẽ kiểm tra'))
  assert.deepEqual(await orderRow(chat), { status: 'AWAITING_PAYMENT', risk_level: 'HIGH' })
  assert.deepEqual(await checks(shop), [{ level: 'HIGH', rule: 'transfer_receipt' }])
  assert.equal(await paused(chat), true)
  assert.equal((await getOrderDetail(shop.id, chat.order.id)).riskLevel, 'HIGH')
  const [alert] = await listAlerts(shop.id, { status: 'OPEN' })
  assert.deepEqual([alert.level, alert.orderId], ['high', chat.order.id])
  const { receipt: evidence } = await getAlert(shop.id, alert.id)
  assert.deepEqual([evidence.conversationId, evidence.imageUrl], [chat.conversationId, IMAGE])
  assert.deepEqual([evidence.reading.amount, evidence.reading.note], [1000, chat.order.payment_code])
  await assert.rejects(getAlert((await makeShop(t)).id, alert.id), { code: 'ALERT_NOT_FOUND' })
  assert.ok(!meta.sent.some((text) => /đã xác nhận thanh toán/i.test(text)))

  assert.equal((await sepay(shop, chat)).outcome, 'PAID')
  assert.deepEqual(await orderRow(chat), { status: 'PAID', risk_level: 'LOW' })
  assert.equal((await listAlerts(shop.id, { status: 'OPEN' })).length, 0)
})

dbTest('ảnh khớp hoàn toàn vẫn không xác nhận tiền, chỉ ở mức cần kiểm tra', async (t) => {
  const shop = await makeShop(t)
  mockMeta(t)
  const chat = await makeCustomerOrder(shop)
  await turn(shop, chat, 'đã chuyển khoản')
  await turn(shop, chat, `[image] ${IMAGE}`, seen(shop, chat))
  assert.deepEqual(await orderRow(chat), { status: 'AWAITING_PAYMENT', risk_level: 'MEDIUM' })
})

dbTest('ảnh thường khi chưa được xin để bot trả lời; ảnh không phải biên lai sau lời báo thì xin lại', async (t) => {
  const shop = await makeShop(t)
  const meta = mockMeta(t)
  const chat = await makeCustomerOrder(shop)
  await turn(shop, chat, `[image] ${IMAGE}`, { content: JSON.stringify({ isReceipt: false }) }, { content: 'Dạ shop xem ảnh rồi ạ.' })
  assert.equal(meta.downloads, 1)
  assert.ok(!meta.sent.some((text) => text.startsWith('Ảnh này chưa phải')))
  await turn(shop, chat, 'ck rồi')
  await turn(shop, chat, `[image] ${IMAGE}`, { content: JSON.stringify({ isReceipt: false }) })
  assert.ok(meta.sent.at(-1).startsWith('Ảnh này chưa phải ảnh giao dịch'))
  assert.deepEqual(await orderRow(chat), { status: 'AWAITING_PAYMENT', risk_level: 'LOW' })
  assert.equal(await paused(chat), false)
})

/** A customer message that arrived before the bot answered the one ahead of it. */
const unanswered = (shop, chat, content) => messages.createAt(shop.id, {
  conversationId: chat.conversationId, mid: randomUUID(), role: 'user', content, messengerPageId: shop.fb_page_id,
})

dbTest('báo đã chuyển rồi gửi ảnh ngay: ảnh sai mở cảnh báo và tạm dừng bot', async (t) => {
  const shop = await makeShop(t)
  const meta = mockMeta(t)
  const chat = await makeCustomerOrder(shop)
  await unanswered(shop, chat, 'Em chuyển rồi, lên đơn cho em nhé')
  await turn(shop, chat, `[image] ${IMAGE}`, seen(shop, chat, { note: 'chuyen tien' }))
  assert.equal(meta.sent.length, 1)
  assert.ok(meta.sent[0].includes('chủ shop sẽ kiểm tra'))
  assert.deepEqual(await orderRow(chat), { status: 'AWAITING_PAYMENT', risk_level: 'HIGH' })
  assert.equal(await paused(chat), true)
  assert.equal((await listAlerts(shop.id, { status: 'OPEN' })).length, 1)
})

dbTest('báo đã chuyển rồi gửi ảnh khác: xin ảnh giao dịch', async (t) => {
  const shop = await makeShop(t)
  const meta = mockMeta(t)
  const chat = await makeCustomerOrder(shop)
  await unanswered(shop, chat, 'em ck rồi')
  await turn(shop, chat, `[image] ${IMAGE}`, { content: JSON.stringify({ isReceipt: false }) })
  assert.ok(meta.sent[0].startsWith('Ảnh này chưa phải ảnh giao dịch'))
  assert.equal(await paused(chat), false)
})

dbTest('ảnh chuyển khoản gửi không kèm lời nào: vẫn cảnh báo và tạm dừng bot; gửi lại thì mở lại cảnh báo', async (t) => {
  const shop = await makeShop(t)
  const meta = mockMeta(t)
  const chat = await makeCustomerOrder(shop)
  await turn(shop, chat, `[image] ${IMAGE}`, seen(shop, chat, { receiverAccount: '9999999999' }))
  assert.ok(meta.sent[0].includes('chủ shop sẽ kiểm tra'))
  assert.equal(await paused(chat), true)
  const [first] = await listAlerts(shop.id, { status: 'OPEN' })
  assert.deepEqual([first.level, first.orderId], ['high', chat.order.id])

  await dismissAlert(shop.id, first.id)
  await turn(shop, chat, `[image] ${IMAGE}`, seen(shop, chat))
  const open = await listAlerts(shop.id, { status: 'OPEN' })
  assert.deepEqual(open.map((alert) => [alert.id, alert.level]), [[first.id, 'mid']])
})

dbTest('ảnh không đọc được khi không chờ tiền: bot trả lời, không cảnh báo', async (t) => {
  const shop = await makeShop(t)
  mockMeta(t)
  const chat = await makeCustomerOrder(shop, { status: 'CANCELLED' })
  await turn(shop, chat, `[image] ${IMAGE}`, { content: 'không đọc được' }, { content: 'Dạ shop xem ảnh rồi ạ.' })
  assert.equal((await listAlerts(shop.id, { status: 'OPEN' })).length, 0)
  assert.equal(await paused(chat), false)
})

dbTest('ảnh sạch gửi sau không hạ mức cảnh báo cao đang mở', async (t) => {
  const shop = await makeShop(t)
  mockMeta(t)
  const chat = await makeCustomerOrder(shop)
  await turn(shop, chat, `[image] ${IMAGE}`, seen(shop, chat, { amount: 1000 }))
  await turn(shop, chat, `[image] ${IMAGE}`, seen(shop, chat))
  assert.deepEqual((await listAlerts(shop.id, { status: 'OPEN' })).map((alert) => alert.level), ['high'])
  assert.equal((await orderRow(chat)).risk_level, 'HIGH')
})

dbTest('chưa có đơn mà gửi ảnh chuyển khoản: cảnh báo kèm ảnh và tạm dừng bot', async (t) => {
  const shop = await makeShop(t)
  const meta = mockMeta(t)
  const chat = await makeCustomerOrder(shop, { status: 'CANCELLED' })
  await turn(shop, chat, `[image] ${IMAGE}`, seen(shop, chat, { receiverAccount: '9999999999' }))
  assert.equal(meta.sent[0], 'Shop đã nhận ảnh của bạn. Chủ shop sẽ kiểm tra rồi phản hồi bạn.')
  assert.equal(await paused(chat), true)
  const [alert] = await listAlerts(shop.id, { status: 'OPEN' })
  assert.deepEqual([alert.level, alert.orderId], ['high', null])
  const { receipt: evidence } = await getAlert(shop.id, alert.id)
  assert.deepEqual([evidence.conversationId, evidence.imageUrl], [chat.conversationId, IMAGE])
})

dbTest('đơn đã nhận tiền: ảnh khớp được xác nhận, ảnh lệch bị cảnh báo', async (t) => {
  const shop = await makeShop(t)
  const meta = mockMeta(t)
  const chat = await makeCustomerOrder(shop, { status: 'PAID' })
  await turn(shop, chat, `[image] ${IMAGE}`, seen(shop, chat))
  assert.ok(meta.sent[0].startsWith('Ngân hàng đã xác nhận thanh toán'))
  assert.equal((await listAlerts(shop.id, { status: 'OPEN' })).length, 0)
  await turn(shop, chat, `[image] ${IMAGE}`, seen(shop, chat, { receiverAccount: '9999999999' }))
  assert.equal((await listAlerts(shop.id, { status: 'OPEN' })).length, 1)
  assert.equal(await paused(chat), true)
})

dbTest('mô hình tra trạng thái cho câu về chuyển khoản: lời trả lời vẫn do máy chủ viết', async (t) => {
  const shop = await makeShop(t)
  const meta = mockMeta(t)
  const chat = await makeCustomerOrder(shop)
  const lookup = { tool_calls: [{ id: randomUUID(), type: 'function', function: { name: 'check_payment_status', arguments: '{}' } }] }
  await turn(shop, chat, 'shop nhận được tiền chuyển khoản chưa', lookup, { content: MODEL_TEXT })
  assert.equal(meta.sent.length, 1)
  assert.ok(meta.sent[0].includes('chưa nhận được thông báo tiền về'))
})

dbTest('xin lại thông tin chuyển khoản không bị đổi thành xin ảnh, dù mô hình có tra trạng thái', async (t) => {
  const shop = await makeShop(t)
  const meta = mockMeta(t)
  const chat = await makeCustomerOrder(shop)
  const lookup = { tool_calls: [{ id: randomUUID(), type: 'function', function: { name: 'check_payment_status', arguments: '{}' } }] }
  await turn(shop, chat, 'shop gửi lại thông tin chuyển khoản giúp em', lookup, { content: MODEL_TEXT })
  assert.ok(!meta.sent.some((text) => text.includes('ảnh chụp')))
})
