import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'
import jwt from 'jsonwebtoken'

const dbOnly = { skip: !process.env.TEST_DATABASE_URL, timeout: 20000 }
const tool = (name, input) => ({
  tool_calls: [{ id: randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(input) } }],
})
const done = { content: 'Mình đã xem dữ liệu.' }
const has = (messages, text) => messages.some(({ content }) => content.includes(text))
const noPastTools = (messages) => messages.every(({ role, tool_calls }) => role !== 'tool' && !tool_calls)
let server, pool, createShop, createUser, env, typingFor, setMockReplies, resetMockCalls, getMockCalls, historyRows
before(async () => {
  if (dbOnly.skip) return
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
  process.env.NODE_ENV = 'test'
  process.env.AI_MOCK = 'true'
  process.env.PROACTIVE_ENABLED = 'false'
  process.env.AI_CONTEXT_LIMIT_TOKENS = '50000'
  ;({ env } = await import('../src/config/env.js'))
  ;({ pool, createShop, createUser } = await import('../test-support/db.js'))
  ;({ historyRows } = await import('../src/services/assistant/store.js'))
  ;({ setMockReplies, resetMockCalls, getMockCalls } = await import('../src/services/ai/mock.js'))
  ;({ typingFor } = await import('../src/services/assistant/events.js'))
  const { createApp } = await import('../src/app.js')
  server = createApp().listen(0, '127.0.0.1')
  await once(server, 'listening')
})
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  await pool?.end()
})

async function owner(name = 'Cửa hàng kiểm tra bộ nhớ') {
  const shop = await createShop(name)
  const user = await createUser(shop.id, randomUUID() + '@example.invalid')
  const token = jwt.sign({ shopId: shop.id }, env.JWT_SECRET, { subject: user.id })
  const call = (method, path, body) => fetch(`http://127.0.0.1:${server.address().port}/api/assistant${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  const post = (conversationId, text) => call('POST', '/messages', { conversationId, text, attachments: [] })
  const idle = async () => {
    for (let i = 0; typingFor(shop.id).length && i < 250; i++) await setTimeout(12)
    assert.equal(typingFor(shop.id).length, 0)
  }
  const send = async (conversationId, text, replies = [done]) => {
    resetMockCalls()
    setMockReplies(replies)
    const response = await post(conversationId, text)
    assert.equal(response.status, 200)
    const { conversationId: id } = await response.json()
    await idle()
    const rows = await historyRows(shop.id, id)
    return { id, prompt: getMockCalls()[0]?.messages, reply: rows.at(-1) }
  }
  return { shop, call, post, idle, send }
}

const expenseChange = () => tool('propose_change', { changes: [{
  entity: 'ledger', action: 'create', data: {
    type: 'EXPENSE', kind: 'EXPENSE', channel: 'CASH', category: 'OTHER', amount: 25000, occurredAt: new Date().toISOString(),
  },
}] })
const stepOf = (turn) => turn.reply.body.blocks.find(({ type }) => type === 'agentStep')
const period = () => ({ from: new Date(Date.now() - 86400000).toISOString(), to: new Date(Date.now() + 86400000).toISOString(), type: 'EXPENSE' })

async function insertExpenses(shopId) {
  const { rows } = await pool.query(`INSERT INTO ledger_entries(shop_id,type,kind,channel,category,amount,occurred_at,manual)
    VALUES($1,'EXPENSE','EXPENSE','CASH','ADS',155000,now(),true),
          ($1,'EXPENSE','EXPENSE','CASH','SHIPPING',85000,
            greatest(now() - interval '20 seconds', date_trunc('day',now(),'Asia/Ho_Chi_Minh')),true) RETURNING id,category`, [shopId])
  return rows.find(({ category }) => category === 'SHIPPING').id
}

test('second listed entry is available for a later delete proposal', dbOnly, async () => {
  const shop = await owner()
  const second = await insertExpenses(shop.shop.id)
  const listed = await shop.send('hub', 'Liệt kê khoản chi', [tool('list_ledger', period()), done])
  const specific = await shop.send(listed.id, 'Khoản thứ hai', [
    tool('query_data', { entity: 'ledger', fields: ['id', 'amount'], filters: [{ field: 'id', op: 'eq', value: second }] }), done,
  ])
  assert(has(specific.prompt, second))
  const deletion = await shop.send(listed.id, 'Xóa cái đó', [
    tool('propose_change', { changes: [{ entity: 'ledger', action: 'delete', id: second }] }), done,
  ])
  assert(noPastTools(deletion.prompt))
  const step = stepOf(deletion)
  assert.equal(step.state, 'waiting')
  const { rows } = await pool.query('SELECT actions FROM assistant_steps WHERE shop_id=$1 AND id=$2', [shop.shop.id, step.stepId])
  assert.equal(rows[0].actions[0].input.entryId, second)
  assert.equal((await pool.query('SELECT id FROM ledger_entries WHERE id=$1', [second])).rowCount, 1)
})

test('later prompts see approval and undo as they now stand', dbOnly, async () => {
  const shop = await owner()
  const proposed = await shop.send('hub', 'Ghi một khoản chi', [expenseChange(), done])
  const { stepId } = stepOf(proposed)
  assert.equal((await shop.call('POST', `/steps/${stepId}/approve`, {})).status, 200)
  const approved = await shop.send(proposed.id, 'Cái vừa rồi xong chưa?')
  assert(has(approved.prompt, 'Thay đổi sổ thu chi · đã duyệt'))
  assert.equal((await shop.call('POST', `/steps/${stepId}/undo`, {})).status, 204)
  const undone = await shop.send(proposed.id, 'Việc đó giờ thế nào?')
  assert(has(undone.prompt, 'Thay đổi sổ thu chi · đã hoàn tác'))
  assert(!has(undone.prompt, 'Thay đổi sổ thu chi · đã duyệt'))
})

test('new sessions share only shop snapshot and cannot cross shop boundaries', dbOnly, async () => {
  const a = await owner('Cửa hàng Tường Lam'), b = await owner('Cửa hàng Khung Xanh')
  const prior = await a.send('hub', 'Dấu nhận biết riêng của phiên trước')
  const fresh = await a.send('hub', 'Mở đầu phiên tiếp theo')
  const foreign = await b.send('hub', 'Mở đầu cửa hàng khác')
  assert.notEqual(fresh.id, prior.id)
  assert(has(fresh.prompt, 'Cửa hàng Tường Lam'))
  assert(!has(fresh.prompt, 'Dấu nhận biết riêng của phiên trước'))
  assert(has(foreign.prompt, 'Cửa hàng Khung Xanh'))
  assert(!has(foreign.prompt, 'Cửa hàng Tường Lam'))
  assert.equal((await b.post(prior.id, 'Hỏi về phiên kia')).status, 404)
})

test('session deletion cancels the pending proposal and forbids new context reads', dbOnly, async () => {
  const shop = await owner()
  const proposed = await shop.send('hub', 'Ghi khoản chi thử', [expenseChange(), done])
  const { stepId } = stepOf(proposed)
  assert.equal((await shop.call('DELETE', `/sessions/${proposed.id}`)).status, 204)
  const removed = (await historyRows(shop.shop.id, proposed.id)).at(-1)
  assert.equal(removed.body.blocks.find(({ type }) => type === 'agentStep').state, 'failed')
  resetMockCalls()
  assert.equal((await shop.post(proposed.id, 'Tiếp tục việc đang làm')).status, 404)
  assert.deepEqual(getMockCalls(), [])
  assert.equal((await shop.call('POST', `/steps/${stepId}/approve`, {})).status, 409)
})

test('simultaneous tabs cannot interleave turns, and the retry sees the saved reply', dbOnly, async () => {
  const shop = await owner()
  const first = await shop.send('hub', 'Mở phiên hai tab')
  setMockReplies([{ content: 'Đã phản hồi yêu cầu trước.', delayMs: 300 }])
  const [a, b] = await Promise.all([shop.post(first.id, 'Yêu cầu đến trước'), shop.post(first.id, 'Yêu cầu đến sau')])
  assert.deepEqual([a.status, b.status].sort(), [200, 409])
  const [accepted, refused] = a.status === 200 ? ['Yêu cầu đến trước', 'Yêu cầu đến sau'] : ['Yêu cầu đến sau', 'Yêu cầu đến trước']
  const busy = a.status === 409 ? await a.json() : await b.json()
  assert.equal(busy.error.code, 'ASSISTANT_BUSY')
  await shop.idle()
  const retry = await shop.send(first.id, refused)
  assert(has(retry.prompt, accepted))
  assert(has(retry.prompt, 'Đã phản hồi yêu cầu trước.'))
  assert.equal(retry.prompt.at(-1).content, refused)
})

test('a ten-thousand-character turn is shortened only when it becomes history', dbOnly, async () => {
  const shop = await owner()
  const text = ('ĐẦU PHIÊN ' + 'x'.repeat(10000)).slice(0, 9989) + ' CUỐI PHIÊN'
  let turn = await shop.send('hub', text)
  assert.equal(turn.prompt.at(-1).content, text)
  for (let i = 0; i < 5; i++) turn = await shop.send(turn.id, 'Xem tiếp trong phiên')
  const old = turn.prompt.find(({ content }) => content.includes('ĐẦU PHIÊN'))
  assert(old.content.includes('…[đã rút gọn]…'))
  assert(old.content.includes('CUỐI PHIÊN'))
  assert(old.content.length < text.length)
})

test('rule mode saves a digest that is available after the model comes back', dbOnly, async () => {
  const shop = await owner()
  const second = await insertExpenses(shop.shop.id)
  const fallback = await shop.send('hub', 'Hôm nay có những khoản chi nào?', [{ unavailable: true }])
  assert(fallback.reply.context.tools.some(({ name, digest }) => name === 'list_ledger' && digest.includes(second)))
  const resumed = await shop.send(fallback.id, 'Nhắc lại khoản vừa tra')
  assert(has(resumed.prompt, second))
  assert(noPastTools(resumed.prompt))
})

test('conversation memory filters private account and customer fields across turns', dbOnly, async () => {
  const shop = await owner()
  const account = '629170045281', phone = '0907316542', address = '19 Đường Kiểm Thử'
  await pool.query('INSERT INTO customers(shop_id,psid,phone,address) VALUES($1,$2,$3,$4)', [shop.shop.id, randomUUID(), phone, address])
  const sensitive = await shop.send('hub', 'Tài khoản ' + account, [
    tool('query_data', { entity: 'customers', fields: ['id', 'phone', 'address'] }), done,
  ])
  const resumed = await shop.send(sensitive.id, 'Xem thêm dữ liệu khác')
  const output = JSON.stringify(resumed.prompt) + JSON.stringify(sensitive.reply.context)
  for (const value of [account, phone, address]) assert(!output.includes(value))
})
