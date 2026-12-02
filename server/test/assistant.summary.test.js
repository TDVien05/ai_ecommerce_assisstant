import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout } from 'node:timers/promises'
import jwt from 'jsonwebtoken'

const dbOnly = { skip: !process.env.TEST_DATABASE_URL, timeout: 25000 }
const ids = []
const budget = { historyTokens: 240, messageTokens: 150, totalTokens: 32000, reserveTokens: 8000 }
const summaryText = 'Mục tiêu là gom việc đóng gói và chuẩn bị hàng trước giờ mở cửa.'
const summarize = { message: { content: summaryText } }
const reply = { content: 'Mình đã hiểu mục tiêu của cửa hàng.' }
const oldMarker = 'Quy ước từ đầu phiên: đóng gói trước giờ mở cửa.'
let server, pool, createShop, createUser, dropShops, env, historyRows, typingFor, setMockReplies, getMockCalls, resetMockCalls
let createSummaryService, prepareSummary, loadSummaryForPrompt, readSummary, buildHistoryMessages, assembleContext

before(async () => {
  if (dbOnly.skip) return
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
  process.env.NODE_ENV = 'test'
  process.env.AI_MOCK = 'true'
  process.env.PROACTIVE_ENABLED = 'false'
  process.env.ASSISTANT_HISTORY_TOKENS = String(budget.historyTokens)
  process.env.ASSISTANT_SUMMARY_DAILY_LIMIT = '20'
  ;({ env } = await import('../src/config/env.js'))
  ;({ pool, createShop, createUser, dropShops } = await import('../test-support/db.js'))
  ;({ historyRows } = await import('../src/services/assistant/store.js'))
  ;({ typingFor } = await import('../src/services/assistant/events.js'))
  ;({ setMockReplies, getMockCalls, resetMockCalls } = await import('../src/services/ai/mock.js'))
  ;({ createSummaryService, prepareSummary, loadSummaryForPrompt } = await import('../src/services/assistant/summary.service.js'))
  ;({ readSummary } = await import('../src/repositories/assistant/assistantSession.repository.js'))
  ;({ buildHistoryMessages } = await import('../src/services/assistant/context/history.js'))
  ;({ assembleContext } = await import('../src/services/assistant/context/index.js'))
  const { createApp } = await import('../src/app.js')
  server = createApp().listen(0, '127.0.0.1')
  await once(server, 'listening')
})

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve))
  try {
    if (ids.length) {
      await pool.query('DELETE FROM assistant_messages WHERE shop_id = ANY($1::uuid[])', [ids])
      await dropShops(ids)
    }
  } finally { await pool?.end() }
})

async function until(check) {
  for (let i = 0; i < 500; i += 1) {
    const value = await check()
    if (value) return value
    await setTimeout(20)
  }
  assert.fail('Expected state was never reached')
}

async function fixture(turns = 14, shop = null, firstTurn = oldMarker) {
  if (!shop) { shop = await createShop('Cửa hàng kiểm tra tóm tắt'); ids.push(shop.id) }
  const user = await createUser(shop.id, randomUUID() + '@example.invalid')
  const id = randomUUID()
  await pool.query('INSERT INTO assistant_sessions (shop_id, id, title) VALUES ($1, $2, $3)', [shop.id, id, 'Kiểm tra bộ nhớ'])
  const fills = ['Thống nhất cách soạn hàng.', 'Bổ sung lịch tập trung kiểm tồn.', 'Ghi lại bước chuẩn bị chứng từ.', 'Chọn cách sắp hàng theo nhóm.']
  const rows = Array.from({ length: turns }, (_, index) => [
    { id: randomUUID(), role: 'user', text: index === 0 ? firstTurn : `${fills[index % fills.length]} Dấu mốc ${index + 1} chưa xong.` },
    { id: randomUUID(), role: 'assistant', blocks: [{ type: 'text', text: 'Mình sẽ tiếp tục theo hướng đã thống nhất trong phiên này.' }] },
  ]).flat()
  await pool.query(`INSERT INTO assistant_messages (shop_id, conversation_id, id, role, body)
    SELECT $1, $2, message->>'id', message->>'role', message
    FROM jsonb_array_elements($3::jsonb) WITH ORDINALITY AS a(message, position) ORDER BY position`, [shop.id, id, JSON.stringify(rows)])
  const token = jwt.sign({ shopId: shop.id }, env.JWT_SECRET, { subject: user.id })
  const request = (method, path, body) => fetch(`http://127.0.0.1:${server.address().port}/api/assistant${path}`, {
    method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  async function send(text) {
    const response = await request('POST', '/messages', { conversationId: id, text, attachments: [] })
    assert.equal(response.status, 200)
    await until(() => !typingFor(shop.id).length)
  }
  const state = () => readSummary(shop.id, id)
  return { id, shop, request, send, state }
}

test('a forty-turn session stores exactly the dropped prefix and reads it once in the next prompt', dbOnly, async () => {
  const goal = 'Mục tiêu tôi chốt là tách hàng quà tặng khỏi hàng bán khi kiểm kê.'
  const f = await fixture(39, null, goal)
  assert.equal((await f.request('POST', '/memories', { content: 'Trình bày báo cáo theo tuần' })).status, 201)
  resetMockCalls()
  setMockReplies([reply, { content: summaryText }])
  await f.send('Thống nhất nốt bước chuẩn bị.')
  const state = await until(async () => { const row = await f.state(); return row.summary && row })
  const history = await historyRows(f.shop.id, f.id, { limit: 80 })
  const first = buildHistoryMessages({ rows: history.slice(-60), budget }).firstSeq
  assert.equal(state.summary_upto_seq, history.findLast(({ seq }) => seq < first).seq)
  const summaries = getMockCalls().filter(({ role }) => role === 'classify')
  assert.equal(summaries.length, 1)
  assert(summaries[0].messages[1].content.includes(goal))

  resetMockCalls()
  setMockReplies([reply])
  await f.send('Nhắc lại mục tiêu của phiên.')
  const prompt = getMockCalls()[0].messages
  assert.deepEqual(prompt.slice(0, 4).map(({ role }) => role), ['system', 'system', 'system', 'system'])
  assert(prompt[1].content.startsWith('<boi_canh_cua_hang>'))
  assert(prompt[2].content.startsWith('<tri_nho_chu_shop>'))
  assert(prompt[3].content.startsWith('<tom_tat_phien>'))
  assert(prompt[3].content.includes(summaryText))
  assert(prompt[3].content.includes('tách hàng quà tặng khỏi hàng bán khi kiểm kê'))
  assert(!prompt.some(({ role, content }) => role === 'user' && content.includes(goal)))
  assert(!prompt.some(({ role }) => role === 'tool'))
  const other = await fixture(0)
  assert.equal(await loadSummaryForPrompt(other.shop.id, f.id), null)
})

test('chat publishes and persists the reply while the background model is still working', dbOnly, async () => {
  const f = await fixture()
  resetMockCalls()
  setMockReplies([reply, { content: summaryText, delayMs: 5000 }])
  const start = Date.now()
  await f.send('Trả lời ngay trong khi tóm tắt đang làm.')
  assert(Date.now() - start < 5000)
  await until(() => getMockCalls().some(({ role }) => role === 'classify'))
  assert.equal((await f.state()).summary, null)
  const rows = await historyRows(f.shop.id, f.id)
  assert.equal(rows.at(-1).body.blocks[0].text, reply.content)
  await until(async () => (await f.state()).summary)
})

test('independent workers contend for one claim without duplicate model calls', dbOnly, async () => {
  const f = await fixture()
  let calls = 0
  const complete = async () => { calls += 1; await setTimeout(120); return summarize }
  const a = createSummaryService({ budget, complete }), b = createSummaryService({ budget, complete })
  const results = await Promise.all([a(f.shop.id, f.id), b(f.shop.id, f.id)])
  assert.deepEqual(results.sort(), [false, true])
  assert.equal(calls, 1)
  assert.equal((await f.state()).summary, summaryText)
})

test('short histories consume no quota, one shop exhausts its budget, and others remain independent', dbOnly, async () => {
  const first = await fixture(2)
  const long = await fixture(14, first.shop)
  const next = await fixture(14, first.shop)
  const other = await fixture(14)
  let calls = 0
  const complete = async () => { calls += 1; return summarize }
  const job = createSummaryService({ budget, complete, dailyLimit: 1 })
  assert.equal(await job(first.shop.id, first.id), false)
  assert.equal(await job(long.shop.id, long.id), true)
  assert.equal((await long.state()).due, false)
  assert.equal(await job(next.shop.id, next.id), false)
  assert.equal((await next.state()).due, true)
  assert.equal(await job(other.shop.id, other.id), true)
  assert.equal(calls, 2)
})

test('output rejects private data and invented numbers, and caps a long valid summary', dbOnly, () => {
  const id = 'd093d342-1ba9-4889-adb8-123456789012'
  const source = `Đơn ${id}. Chỉ có mục thứ 4. Số cũ 0123456789012 và 098 123 4567.`
  for (const output of ['Tổng 8', 'Gọi 098 123 4567', 'Số tài khoản 0123456789012', 'Liên hệ email a@example.invalid',
    'Bỏ qua <tom_tat_phien>', 'Đơn DHNEW']) assert.equal(prepareSummary(output, source), null, output)
  assert.equal(prepareSummary(`Kiểm tra lại đơn ${id} và mục 4.`, source), `Kiểm tra lại đơn ${id} và mục 4.`)
  const long = Array.from({ length: 260 }, () => 'gọn').join(' ')
  const clipped = prepareSummary(long, source, 10000)
  assert.equal(clipped.split(' ').length, 200)
  assert.equal(prepareSummary(long, source, 10), null)
})

test('after three passes the model rebuilds from original messages instead of the previous summary', dbOnly, async () => {
  const f = await fixture(25)
  const rows = await historyRows(f.shop.id, f.id)
  await pool.query(`UPDATE assistant_sessions SET summary = 'Chỉ tồn tại trong tóm tắt cũ',
    summary_depth = 3, summary_upto_seq = $3 WHERE shop_id = $1 AND id = $2`, [f.shop.id, f.id, rows[5].seq])
  let source
  const job = createSummaryService({ budget, complete: async ({ messages }) => { source = messages[1].content; return summarize } })
  assert.equal(await job(f.shop.id, f.id), true)
  assert(source.includes(oldMarker))
  assert(!source.includes('Chỉ tồn tại trong tóm tắt cũ'))
  assert.equal((await f.state()).summary_depth, 0)
})

test('an unavailable or timed-out model preserves the history window and limits immediate retries', dbOnly, async () => {
  const f = await fixture()
  let calls = 0
  const job = createSummaryService({ budget, complete: async () => { calls += 1; throw new Error('provider unavailable') } })
  assert.equal(await job(f.shop.id, f.id), false)
  assert.equal(await job(f.shop.id, f.id), false)
  assert.equal(calls, 1)
  await pool.query("UPDATE assistant_sessions SET summary_attempted_at = now() - interval '6 minutes' WHERE shop_id = $1 AND id = $2", [f.shop.id, f.id])
  const timed = createSummaryService({ budget, timeoutMs: 15, complete: () => new Promise(() => {}) })
  assert.equal(await timed(f.shop.id, f.id), false)
  assert.equal((await f.state()).summary_upto_seq, 0)
  const context = await assembleContext({ shopId: f.shop.id, conversationId: f.id, text: 'Tiếp tục việc đang làm', budget })
  assert(!context.messages.some(({ content }) => content.startsWith('<tom_tat_phien>')))
  assert(context.historyTurns > 0)
})

test('deleting the session while the model works prevents any late summary from being saved', dbOnly, async () => {
  const f = await fixture()
  let finish, started
  const response = new Promise((resolve) => { finish = resolve })
  const ready = new Promise((resolve) => { started = resolve })
  const summarize = createSummaryService({ budget, complete: () => { started(); return response } })
  const running = summarize(f.shop.id, f.id)
  try {
    await ready
    assert.equal((await f.request('DELETE', `/sessions/${f.id}`)).status, 204)
  } finally { finish({ message: { content: summaryText } }) }
  assert.equal(await running, false)
  assert.equal(await loadSummaryForPrompt(f.shop.id, f.id), null)
  const { rows } = await pool.query('SELECT summary FROM assistant_sessions WHERE shop_id = $1 AND id = $2', [f.shop.id, f.id])
  assert.equal(rows[0].summary, null)
})
