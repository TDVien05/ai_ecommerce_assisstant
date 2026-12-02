import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout } from 'node:timers/promises'
import jwt from 'jsonwebtoken'

const tool = (name, input) => ({
  tool_calls: [{ id: randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(input) } }],
})

test('owner chat stores safe tool context and reads only its own live conversation history', { skip: !process.env.TEST_DATABASE_URL, timeout: 20000 }, async (t) => {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
  process.env.NODE_ENV = 'test'
  process.env.AI_MOCK = 'true'
  process.env.PROACTIVE_ENABLED = 'false'
  const { createShop, createUser, dropShops, pool } = await import('../test-support/db.js')
  const { env } = await import('../src/config/env.js')
  const { createApp } = await import('../src/app.js')
  const { recover, snapshot } = await import('../src/services/assistant/assistant.service.js')
  const { historyRows, insertMessage, recentMessages } = await import('../src/services/assistant/store.js')
  const { getMockCalls, resetMockCalls, setMockReplies } = await import('../src/services/ai/mock.js')
  const { typingFor } = await import('../src/services/assistant/events.js')
  const server = createApp().listen(0, '127.0.0.1')
  const createdShops = []
  t.after(async () => {
    try {
      await new Promise((resolve) => server.close(resolve))
      if (createdShops.length) {
        for (const table of ['assistant_action_log', 'assistant_steps', 'assistant_messages', 'assistant_sessions', 'ledger_entries', 'users']) {
          await pool.query(`DELETE FROM ${table} WHERE shop_id = ANY($1::uuid[])`, [createdShops])
        }
        await dropShops(...createdShops)
      }
    } finally {
      await pool.end()
    }
  })
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}/api/assistant`
  const owner = await createShop()
  createdShops.push(owner.id)
  const other = await createShop()
  createdShops.push(other.id)
  const auth = async ({ id }) => {
    const user = await createUser(id, `${randomUUID()}@example.invalid`)
    return jwt.sign({ shopId: id }, env.JWT_SECRET, { subject: user.id })
  }
  const ownerToken = await auth(owner), otherToken = await auth(other)
  const request = (method, path, data, token = ownerToken) => fetch(base + path, {
    method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    ...(data !== undefined && { body: JSON.stringify(data) }),
  })
  async function send(conversationId, text, shopId = owner.id, token = ownerToken) {
    resetMockCalls()
    const response = await request('POST', '/messages', { conversationId, text, attachments: [] }, token)
    assert.equal(response.status, 200)
    const result = await response.json()
    for (let i = 0; typingFor(shopId).length && i < 160; i += 1) await setTimeout(20)
    assert.equal(typingFor(shopId).length, 0, 'assistant turn did not complete')
    return { ...result, calls: getMockCalls() }
  }

  const amount = 150000
  const phone = '0907316542', account = '629170045281', address = '19 Đường Kiểm Thử'
  const note = `Điện thoại ${phone}, địa chỉ: ${address}.`
  const { rows: [entry] } = await pool.query(
    "INSERT INTO ledger_entries (shop_id,type,kind,category,amount,note,occurred_at) VALUES ($1,'EXPENSE','EXPENSE','SHIPPING',$2,$3,$4) RETURNING id",
    [owner.id, amount, note, '2026-11-02T12:15:00+07:00'],
  )
  const range = { from: '2026-11-02T00:00:00+07:00', to: '2026-11-03T00:00:00+07:00' }
  setMockReplies([tool('list_ledger', { ...range, type: 'EXPENSE' }), { content: 'Mình đã xem.' }])
  const first = await send('hub', 'Hôm nay có những khoản chi nào?')
  const id = first.conversationId
  const rows = await historyRows(owner.id, id)
  assert.deepEqual(rows.map(({ role }) => role), ['user', 'assistant'])
  assert.equal(rows[0].context, null)
  assert.equal(rows[1].context.kind, 'answer')
  assert(rows[1].context.tools[0].digest.includes(entry.id))
  const stored = JSON.stringify(rows[1].context)
  for (const value of [phone, address, note]) assert(!stored.includes(value))
  assert(!Object.hasOwn((await recentMessages(owner.id, id)).at(-1), 'context'))
  assert(!Object.hasOwn((await snapshot(owner.id)).conversations[id].at(-1), 'context'))
  assert.deepEqual(await historyRows(other.id, id), [])
  assert.deepEqual((await historyRows(owner.id, id, { limit: 1, afterSeq: rows[0].seq })).map(({ id }) => id), [rows[1].id])

  setMockReplies([
    tool('query_data', { entity: 'ledger', fields: ['id', 'amount'], filters: [{ field: 'id', op: 'eq', value: entry.id }] }),
    tool('propose_change', { changes: [{ entity: 'ledger', action: 'update', id: entry.id, data: { amount: 300000 } }] }),
    { content: 'Mình đã chuẩn bị đề xuất.' },
  ])
  const followUp = await send(id, 'Sửa khoản đầu tiên thành 300 nghìn.')
  const initialPrompt = followUp.calls[0].messages
  assert.deepEqual(initialPrompt.map(({ role }) => role), ['system', 'system', 'user', 'assistant', 'user'])
  assert(initialPrompt[3].content.includes(entry.id))
  assert(initialPrompt.every((message) => !Object.hasOwn(message, 'tool_calls') && !Object.hasOwn(message, 'tool_call_id')))
  for (const value of [phone, address, note]) assert(!JSON.stringify(initialPrompt).includes(value))
  const proposal = (await historyRows(owner.id, id)).at(-1)
  const step = proposal.body.blocks.find(({ type }) => type === 'agentStep')
  assert.equal(step.state, 'waiting')
  assert.equal((await request('POST', `/steps/${step.stepId}/approve`, {})).status, 200)
  assert.equal(Number((await pool.query('SELECT amount FROM ledger_entries WHERE id = $1', [entry.id])).rows[0].amount), 300000)

  const bankText = `Tài khoản ${account}`
  setMockReplies([{ content: 'Mình đã ghi nhận yêu cầu.' }])
  const withBank = await send(id, bankText)
  const userTexts = withBank.calls[0].messages.filter(({ role }) => role === 'user').map(({ content }) => content)
  assert.equal(userTexts.filter((text) => text.includes(bankText)).length, 1)
  assert(!userTexts.some((text) => text.includes('****')), 'current redacted row should be excluded by ID')
  assert(withBank.calls[0].messages.some(({ content }) => content.includes('Thay đổi sổ thu chi · đã duyệt')))

  await insertMessage(owner.id, id, { id: randomUUID(), role: 'assistant', blocks: [{ type: 'text', text: 'Lỗi không đưa vào ngữ cảnh' }] }, undefined, { v: 1, kind: 'error', tools: [] })
  await insertMessage(owner.id, id, { id: randomUUID(), role: 'user', text: 'Tin đã lưu trước khi khởi động' })
  await recover()
  assert.equal((await historyRows(owner.id, id)).at(-1).context.kind, 'system')
  const resumed = await send(id, 'Tiếp tục kiểm tra')
  const history = resumed.calls[0].messages
  const joined = JSON.stringify(history)
  for (const value of [account, 'Lỗi không đưa vào ngữ cảnh', 'Lượt trả lời bị gián đoạn']) assert(!joined.includes(value))
  assert(joined.includes('Tin đã lưu trước khi khởi động'))
  const turns = history.filter(({ role }) => role !== 'system')
  for (let i = 1; i < turns.length; i += 1) assert.notEqual(turns[i].role, turns[i - 1].role)

  const foreign = await send('hub', 'Tôi đang ở cửa hàng khác', other.id, otherToken)
  assert(!JSON.stringify(foreign.calls).includes(entry.id))
  assert(!JSON.stringify(foreign.calls).includes('Hôm nay có những khoản chi nào?'))
  assert.equal((await request('DELETE', `/sessions/${id}`)).status, 204)
  resetMockCalls()
  assert.equal((await request('POST', '/messages', { conversationId: id, text: 'Cái đó', attachments: [] })).status, 404)
  assert.deepEqual(getMockCalls(), [])
})
