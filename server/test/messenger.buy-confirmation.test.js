// "Có nhé" after the shop offered to sell: the turn must move the order on, never list the product
// again. Runs against PostgreSQL; the model is scripted and Meta is faked.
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
const { isBuyConfirmation } = await import('../src/services/messenger/order-agreement.js')
const customers = await import('../src/repositories/messenger/customer.repository.js')
const conversations = await import('../src/repositories/messenger/conversation.repository.js')
const messages = await import('../src/repositories/messenger/message.repository.js')

let ready
const localFetch = globalThis.fetch
before(async () => { ready = await dbAvailable() })
after(() => pool.end())

const OFFER = 'Mẫu giày sneaker trắng này là da tổng hợp, đế cao su. Bạn muốn đặt mua mẫu này không ạ?'

test('chỉ tính là đồng ý mua khi shop vừa mời mua và khách trả lời ngắn', () => {
  for (const text of ['Có nhé', 'có ạ', 'ok shop', 'dạ mua luôn', 'lấy nha']) assert.ok(isBuyConfirmation(text, OFFER), text)
  for (const text of ['không', 'có màu khác không?', 'có size 44 không shop', 'để mình xem đã']) assert.ok(!isBuyConfirmation(text, OFFER), text)
  assert.ok(!isBuyConfirmation('Có nhé', 'Bạn muốn xem thêm mẫu khác không ạ?'))
  assert.ok(!isBuyConfirmation('Có nhé', undefined))
})

async function setup(t, extra = {}) {
  const shop = await createShop('Khách đồng ý mua', {
    fb_page_id: randomUUID(), fb_page_token: encryptSecret(randomUUID()), bank_code: 'MB',
    bank_account_number: String(randomInt(10 ** 9, 10 ** 10)), dispatch_province: 'TP. Hồ Chí Minh',
    messenger_auto_order: true, messenger_auto_send: true, sepay_webhook_secret: encryptSecret(randomUUID()), ...extra,
  })
  t.after(() => dropShops(shop.id))
  const { rows } = await pool.query(
    `INSERT INTO products (shop_id, name, price, cost, stock, description)
     VALUES ($1, 'Giày sneaker trắng', 100000, 50000, 40, 'Da tổng hợp, đế cao su, size 36-43') RETURNING id`, [shop.id])
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (new URL(url).hostname !== 'graph.facebook.com') return localFetch(url, init)
    sent.push(JSON.parse(init.body).message.text)
    return Response.json({ message_id: randomUUID() })
  })
  const psid = randomUUID()
  const customer = await customers.upsertByPsid(shop.id, { psid })
  const conversation = await conversations.ensureForCustomer(shop.id, customer.id)
  const add = (role, content, ago, mid = randomUUID()) => messages.createAt(shop.id, {
    conversationId: conversation.id, mid, role, content, createdAt: new Date(Date.now() - ago), messengerPageId: shop.fb_page_id,
  })
  await add('assistant', OFFER, 60000)
  const inboundMid = randomUUID()
  await add('user', 'Có nhé', 1000, inboundMid)
  const run = (options = {}) => answerCustomer({ shopId: shop.id, psid, conversationId: conversation.id, inboundMid, ...options })
  return { productId: rows[0].id, sent, run }
}

const call = (name, input) => ({ tool_calls: [{ id: randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(input) } }] })
// States a colour the data does not record, which is what makes the server drop a reply.
const INVENTED = 'Dạ mẫu này màu đen, bạn lấy nhé.'

const dbTest = (name, run) => test(name, async (t) => {
  if (!ready) return t.skip('PostgreSQL không truy cập được')
  return run(t)
})

dbTest('mô hình chỉ trả lời suông: máy chủ yêu cầu lại và đơn đi tiếp', async (t) => {
  const { productId, sent, run } = await setup(t)
  setMockReplies([{ content: 'Dạ bạn đợi shop chút nhé.' }, call('quote_order', { items: [{ productId, quantity: 1 }] }), { content: 'Xong.' }])
  await run()
  assert.equal(sent.length, 1)
  assert.ok(sent[0].startsWith('Để báo giá'), sent[0])
})

dbTest('câu của mô hình bị loại: chờ chủ shop, không gửi lại thẻ sản phẩm', async (t) => {
  const { productId, sent, run } = await setup(t)
  const looked = call('get_product_info', { productIds: [productId] })
  setMockReplies([looked, { content: INVENTED }, looked, { content: INVENTED }, looked, { content: INVENTED }])
  const result = await run()
  assert.deepEqual(sent, [])
  assert.equal(result.draft.status, 'DRAFT')
  assert.ok(!result.draft.content.includes('Bạn quan tâm mẫu nào'), result.draft.content)
})

dbTest('tắt tự tạo đơn, câu của mô hình trượt bước kiểm chứng: không gửi thẻ sản phẩm', async (t) => {
  const { productId, sent, run } = await setup(t, { messenger_auto_order: false })
  const answer = [call('get_product_info', { productIds: [productId] }), { content: 'Dạ mẫu này size 36-43, bạn chọn size nhé.' }]
  // The server has ordering on, so the model is asked twice before its words are checked.
  setMockReplies([...answer, ...answer])
  let verified = 0
  const result = await run({ verify: async () => { verified += 1; return false } })
  assert.equal(verified, 1)
  assert.deepEqual(sent, [])
  assert.equal(result.draft.status, 'DRAFT')
  assert.equal(result.draft.content, 'Dạ mẫu này size 36-43, bạn chọn size nhé.')
})
