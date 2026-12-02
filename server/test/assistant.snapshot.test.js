import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout } from 'node:timers/promises'
import jwt from 'jsonwebtoken'
import { estimateTokens } from '../src/services/assistant/context/tokens.js'

process.env.NODE_ENV = 'test'
process.env.AI_MOCK = 'true'
process.env.PROACTIVE_ENABLED = 'false'
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
const { buildSnapshot, createSnapshotLoader, invalidateSnapshot, snapshotContent } = await import('../src/services/assistant/context/snapshot.service.js')
const fixed = new Date('2026-12-03T02:15:00Z')
const example = {
  now: fixed, shopName: 'Cửa hàng kiểm tra', alerts: [], steps: [], orders: { waiting: 4, overdue: 1 },
  requests: 2, drafts: 3, unclassified: 7, messengerConnected: true,
}
const tool = (name, input) => ({
  tool_calls: [{ id: randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(input) } }],
})
let server, pool, createShop, createUser, createAlert, env, historyRows, setMockReplies, getMockCalls, resetMockCalls, typingFor
const dbOnly = { skip: !process.env.TEST_DATABASE_URL, timeout: 20000 }
before(async () => {
  if (dbOnly.skip) return
  ;({ pool, createShop, createUser } = await import('../test-support/db.js'))
  ;({ env } = await import('../src/config/env.js'))
  ;({ createAlert } = await import('../src/services/alerts/alerts.service.js'))
  ;({ historyRows } = await import('../src/services/assistant/store.js'))
  ;({ setMockReplies, getMockCalls, resetMockCalls } = await import('../src/services/ai/mock.js'))
  ;({ typingFor } = await import('../src/services/assistant/events.js'))
  const { createApp } = await import('../src/app.js')
  server = createApp().listen(0, '127.0.0.1')
  await once(server, 'listening')
})
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  await pool?.end()
})

async function makeOwner(shop) {
  const user = await createUser(shop.id, `${randomUUID()}@example.invalid`)
  const auth = jwt.sign({ shopId: shop.id }, env.JWT_SECRET, { subject: user.id })
  const call = (method, path, body) => fetch(`http://127.0.0.1:${server.address().port}/api/assistant${path}`, {
    method, headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  let conversationId = 'hub'
  const send = async (text, replies) => {
    resetMockCalls()
    setMockReplies(replies)
    const response = await call('POST', '/messages', { conversationId, text, attachments: [] })
    assert.equal(response.status, 200)
    ;({ conversationId } = await response.json())
    for (let i = 0; typingFor(shop.id).length && i < 180; i++) await setTimeout(15)
    assert.equal(typingFor(shop.id).length, 0)
    return { messages: getMockCalls()[0]?.messages, reply: (await historyRows(shop.id, conversationId)).at(-1) }
  }
  return { call, send }
}

test('shop facts count only open, waiting and unclassified rows for the authenticated shop', dbOnly, async () => {
  const owner = await createShop('Cửa hàng kiểm tra riêng')
  const other = await createShop('Cửa hàng tách biệt')
  for (const [shop, level] of [[owner,'high'],[owner,'mid'],[other,'high']]) {
    await createAlert(shop.id, { eventKey: randomUUID(), level, title: 'Có dấu hiệu bất thường cần kiểm tra', reasons: ['Kiểm tra'] })
  }
  const { rows: [{ id: customerId }] } = await pool.query('INSERT INTO customers(shop_id,psid) VALUES($1,$2) RETURNING id', [owner.id, randomUUID()])
  await pool.query("INSERT INTO orders(shop_id,customer_id,payment_code,subtotal,total,expires_at) VALUES($1,$2,$3,7654321,7654321, now() - interval '1 hour')",
    [owner.id, customerId, randomUUID()])
  await pool.query("INSERT INTO ledger_entries(shop_id,type,category,amount,occurred_at) VALUES($1,'EXPENSE','OTHER',5432109,date_trunc('month',now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh')", [owner.id])
  const a = await buildSnapshot(owner.id), b = await buildSnapshot(other.id)
  assert.equal(a.alerts[0].total, 2)
  assert.equal(b.alerts[0].total, 1)
  assert.deepEqual(a.orders, { waiting: 1, overdue: 1 })
  assert.deepEqual(b.orders, { waiting: 0, overdue: 0 })
  assert.equal(a.unclassified, 1)
  assert.equal(b.unclassified, 0)
  assert(!snapshotContent(a).includes(b.shopName))
  assert(!/7654321|5432109/.test(snapshotContent(a)))
})

test('free-form alert and approval data are replaced with safe labels', () => {
  const raw = 'Nguyễn Văn Kiểm 0913456789 địa chỉ: 83 Đường Thử, số tài khoản 217500000007'
  const content = snapshotContent({ ...example,
    alerts: [{ level: 'high', title: raw, total: 2 }, { level: 'mid', title: 'Có đơn quá hạn thanh toán', total: 2 }],
    steps: [{ entities: ['bank', 'orders'], title: raw, total: 1 }],
    customer: { name: 'Nguyễn Văn Kiểm', message: 'Nội dung tin khách' },
  })
  assert.match(content, /Cảnh báo đang mở: 2 \(cao: Cảnh báo cần kiểm tra; trung bình: Có đơn quá hạn thanh toán\)/)
  assert.match(content, /Đề xuất chờ duyệt: 1 \(Thông tin nhận tiền, Đơn hàng\)/)
  assert(!/Nguyễn Văn Kiểm|0913456789|217500000007|83 Đường Thử|Nội dung tin khách/.test(content))
})

test('Vietnam time and the data wrapper survive suffix trimming', () => {
  const content = snapshotContent(example, 100)
  assert(content.startsWith('<boi_canh_cua_hang>\n'))
  assert(content.endsWith('\n</boi_canh_cua_hang>'))
  assert.match(content, /09:15/)
  assert.match(content, /hãy gọi công cụ/)
  assert(!content.includes('Khoản chưa phân loại'))
  assert(estimateTokens(content) <= 100)
  assert.equal(snapshotContent(example, 10), null)
})

test('unavailable or slow shop facts leave the current request available', async () => {
  const { assembleContext } = await import('../src/services/assistant/context/index.js')
  for (const read of [async () => { throw new Error('private diagnostic') }, () => new Promise(() => {})]) {
    const { load } = createSnapshotLoader({ read, timeoutMs: 20, enabled: true })
    const result = await assembleContext({ shopId: null, conversationId: 'invalid', text: 'Nội dung hiện tại', loadSnapshot: load })
    assert.deepEqual(result.messages.map(({ role }) => role), ['system', 'user'])
    assert.equal(result.messages.at(-1).content, 'Nội dung hiện tại')
  }
})

test('shop cache shares concurrent reads, expires and invalidates only the chosen shop', async () => {
  let clock = fixed.getTime(), reads = 0
  const watcher = createSnapshotLoader({
    enabled: true, now: () => new Date(clock), read: async () => ({ ...example, unclassified: ++reads }),
  })
  const [left, repeated, other] = await Promise.all([watcher.load('shop-a'), watcher.load('shop-a'), watcher.load('shop-b')])
  assert.equal(left, repeated)
  assert.equal(other.unclassified, 2)
  watcher.invalidate('shop-a')
  assert.equal((await watcher.load('shop-a')).unclassified, 3)
  assert.equal(await watcher.load('shop-b'), other)
  clock += 30000
  assert.equal((await watcher.load('shop-b')).unclassified, 4)
  const disabled = createSnapshotLoader({ enabled: false, read: () => { throw new Error('should not read') } })
  assert.equal(await disabled.load('shop-a'), null)
})

test('approval clears cached pending counts after commit', dbOnly, async () => {
  const shop = await createShop('Cửa hàng trước khi đổi')
  const owner = await makeOwner(shop)
  const result = await owner.send('Đổi tên cửa hàng', [tool('propose_change', {
    changes: [{ entity: 'shop', action: 'update', data: { name: 'Cửa hàng đã đổi' } }],
  }), { content: 'Mình đã soạn đề xuất.' }])
  const step = result.reply.body.blocks.find(({ type }) => type === 'agentStep')
  assert.equal((await buildSnapshot(shop.id)).steps[0].total, 1)
  assert.equal((await owner.call('POST', `/steps/${step.stepId}/approve`, {})).status, 200)
  const next = await owner.send('Còn đề xuất nào đang chờ không?', [{ content: 'Bạn có thể xem thẻ đề xuất.' }])
  assert.match(next.messages[0].content, /Cửa hàng đã đổi/)
  assert.match(next.messages[1].content, /Đề xuất chờ duyệt: 0/)
  invalidateSnapshot(shop.id)
})

test('owner prompt adds the snapshot after system instructions, while a fresh tool supplies numbers', dbOnly, async () => {
  const shop = await createShop('Cửa hàng kiểm tra công cụ')
  const owner = await makeOwner(shop)
  const before = await buildSnapshot(shop.id)
  assert.equal(before.alerts.length, 0)
  await createAlert(shop.id, { eventKey: randomUUID(), level: 'high', title: 'Có dấu hiệu bất thường cần kiểm tra', reasons: ['Kiểm tra'] })
  const result = await owner.send('Có gì cần xử lý không?', [
    tool('query_data', { entity: 'alerts', fields: ['id', 'level'], filters: [{ field: 'status', op: 'eq', value: 'OPEN' }] }),
    { content: 'Mình tìm thấy cảnh báo cần kiểm tra.' },
  ])
  assert.deepEqual(result.messages.map(({ role }) => role), ['system', 'system', 'user'])
  assert.match(result.messages[1].content, /^<boi_canh_cua_hang>/)
  assert.match(result.messages[1].content, /Cảnh báo đang mở: 1/)
  assert(result.reply.context.tools.some(({ name }) => name === 'query_data'))
  assert.equal(result.reply.body.blocks[0].type, 'dataTable')
  const explanation = await owner.send('Hướng dẫn kiểm tra', [{ content: 'Bạn có thể mở trang Cảnh báo để kiểm tra.' }])
  assert.equal(explanation.reply.body.blocks[0].text, 'Bạn có thể mở trang Cảnh báo để kiểm tra.')
})
