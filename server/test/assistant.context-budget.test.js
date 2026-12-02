import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout } from 'node:timers/promises'
import jwt from 'jsonwebtoken'
import { buildHistoryMessages, interruptedReply } from '../src/services/assistant/context/history.js'
import { estimateMessages, estimateTokens, truncateToTokens } from '../src/services/assistant/context/tokens.js'

process.env.ASSISTANT_HISTORY_TOKENS = '700'
process.env.AI_MOCK = 'true'
process.env.NODE_ENV = 'test'
process.env.PROACTIVE_ENABLED = 'false'

const user = (id, text) => ({ id, role: 'user', body: { text } })
const reply = (id, text, tools = []) => ({
  id, role: 'assistant', body: { blocks: [{ type: 'text', text }] }, context: { v: 1, kind: 'answer', tools },
})
const budget = { historyTokens: 6000, messageTokens: 1500, totalTokens: 24000, reserveTokens: 8000 }

test('token estimates handle ASCII, Vietnamese, emoji and an empty string', () => {
  const cases = ['', '{"count":1234}', 'Kết quả kinh doanh', '🙂🧪🙂🧪']
  for (const value of cases) assert(Number.isSafeInteger(estimateTokens(value)) && estimateTokens(value) >= 4)
  assert(estimateTokens('đ'.repeat(70)) > estimateTokens('a'.repeat(70)))
  const clipped = truncateToTokens('😀'.repeat(100), 15)
  assert(estimateTokens(clipped) <= 15)
  assert(!/[\uD800-\uDFFF]/u.test(clipped))
})

test('a 200-turn history drops whole oldest turns under its cap', () => {
  const rows = Array.from({ length: 200 }, (_, index) => [
    user(`u${index}`, `Mã lượt ${index}. ${'Một đoạn dài trong lịch sử. '.repeat(50)}`),
    reply(`a${index}`, `Đã trả lời lượt ${index}. ${'Kết quả có nhiều thông tin. '.repeat(60)}`),
  ]).flat()
  const result = buildHistoryMessages({ rows, budget })
  assert(result.droppedTurns > 100)
  assert.equal(result.historyTurns + result.droppedTurns, 200)
  assert.equal(result.estimatedTokens, estimateMessages(result.messages))
  assert(result.estimatedTokens <= budget.historyTokens)
  assert(result.messages[0].content.includes(`Mã lượt ${result.droppedTurns}.`))
  assert(result.messages.at(-1).content.includes('Đã trả lời lượt 199.'))
  assert(result.messages.every((message, index) => message.role === (index % 2 ? 'assistant' : 'user') && message.content))
})

test('aging retains all recent references, three in older digests and text in the oldest turn', () => {
  const ids = Array.from({ length: 4 }, () => randomUUID())
  const tool = { name: 'list_ledger', digest: ['Có các khoản chi', ...ids, 'dòng chi tiết cuối'].join('\n') }
  const rows = Array.from({ length: 4 }, (_, index) => [user(`u${index}`, 'Xem khoản chi'), reply(`a${index}`, 'Đã tra cứu.', [tool])]).flat()
  const assistant = buildHistoryMessages({ rows, budget }).messages.filter(({ role }) => role === 'assistant').map(({ content }) => content)
  assert.equal(assistant[0], 'Đã tra cứu.')
  assert(assistant[1].includes(ids[2]))
  assert(!assistant[1].includes(ids[3]))
  assert(!assistant[1].includes('dòng chi tiết cuối'))
  assert(assistant.slice(2).every((content) => content.includes(ids[3]) && content.includes('dòng chi tiết cuối')))
})

test('long messages keep the head and tail while shortened data stays inside its tag', () => {
  const text = 'PHẦN ĐẦU ' + 'x'.repeat(9982) + ' PHẦN CUỐI'
  const tool = { name: 'get_report', digest: 'Một dòng dữ liệu rất dài. '.repeat(200) }
  const rows = [user('first', text), reply('answer', 'Đã xem dữ liệu.', [tool])]
  const { messages } = buildHistoryMessages({ rows, budget: { ...budget, messageTokens: 200 } })
  assert.match(messages[0].content, /PHẦN ĐẦU.*…\[đã rút gọn\]….+PHẦN CUỐI/u)
  assert(messages.every(({ content }) => estimateTokens(content) <= 200))
  assert.match(messages[1].content, /<du_lieu>[\s\S]+<\/du_lieu>$/u)
})

test('a 50-token history keeps the newest pair and skips interrupted or orphan replies', () => {
  const rows = [
    reply('orphan', 'Không có yêu cầu'),
    user('old', 'Lịch sử cũ'),
    reply('error', interruptedReply),
    user('fresh', 'Yêu cầu mới nhất '.repeat(60)),
    reply('fresh-answer', 'Kết quả mới nhất '.repeat(60)),
    user('current', 'Loại theo ID'),
  ]
  const result = buildHistoryMessages({ rows, currentMessageId: 'current', budget: { ...budget, historyTokens: 50 } })
  assert.deepEqual(result.messages.map(({ role }) => role), ['user', 'assistant'])
  assert.equal(result.historyTurns, 1)
  assert(result.estimatedTokens <= 50)
  assert(!JSON.stringify(result).includes(interruptedReply))
  assert(!JSON.stringify(result).includes('Loại theo ID'))
})

test('history load failure and a tiny total budget still preserve the current request', async () => {
  const { assembleContext } = await import('../src/services/assistant/context/index.js')
  const text = ('Nội dung yêu cầu hiện tại. '.repeat(500)).slice(0, 10000)
  const result = await assembleContext({ shopId: null, conversationId: 'invalid', text, budget: { ...budget, totalTokens: 10 } })
  assert.deepEqual(result.messages.map(({ role }) => role), ['system', 'user'])
  assert.equal(result.messages[1].content, text)
  assert.equal(result.historyTurns, 0)
  assert(result.estimatedTokens > 10)
})

test('HTTP chat stays within the history budget after 30 turns without replay or private data', { skip: !process.env.TEST_DATABASE_URL, timeout: 30000 }, async (t) => {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
  const { env } = await import('../src/config/env.js')
  const { createApp } = await import('../src/app.js')
  const { createShop, createUser, pool } = await import('../test-support/db.js')
  const { getMockCalls, resetMockCalls, setMockReplies } = await import('../src/services/ai/mock.js')
  const { typingFor } = await import('../src/services/assistant/events.js')
  const { assembleContext } = await import('../src/services/assistant/context/index.js')
  const { z } = await import('zod')
  const server = createApp().listen(0, '127.0.0.1')
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve))
    await pool.end()
  })
  await once(server, 'listening')
  const shop = await createShop(), person = await createUser(shop.id, `${randomUUID()}@example.invalid`)
  const auth = jwt.sign({ shopId: shop.id }, env.JWT_SECRET, { subject: person.id })
  let conversationId = 'hub'
  const firstText = 'PRIVATE-FIRST-MARKER'
  const bank = '629170045281'
  const current = 'Câu hỏi đang gửi ' + 'x'.repeat(9900) + ' cuối nguyên vẹn'
  let beforeLongTurn
  for (let index = 0; index < 30; index += 1) {
    resetMockCalls()
    setMockReplies([{ content: 'Mình đã xem dữ liệu.' }])
    const text = index === 29 ? current : `Yêu cầu ${index}. ${index === 0 ? firstText : ''} ${'Nội dung trước trong phiên. '.repeat(50)}${index === 27 ? 'Tài khoản ' + bank : ''}`
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/assistant/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ conversationId, text, attachments: [] }),
    })
    assert.equal(response.status, 200)
    ;({ conversationId } = await response.json())
    for (let attempt = 0; typingFor(shop.id).length && attempt < 150; attempt += 1) await setTimeout(12)
    assert.equal(typingFor(shop.id).length, 0)
    if (index === 28) beforeLongTurn = getMockCalls().at(-1).messages
  }
  const { messages } = getMockCalls().at(-1)
  assert.equal(messages.at(-1).content, current)
  assert(estimateMessages(beforeLongTurn.slice(0, -1).filter(({ role }) => role !== 'system')) <= 700)
  assert(beforeLongTurn.some(({ content }) => content.includes('Yêu cầu 27.')))
  assert(!JSON.stringify(beforeLongTurn).includes(firstText))
  assert(!JSON.stringify(beforeLongTurn).includes(bank))
  assert([...beforeLongTurn, ...messages].every(({ role, tool_calls }) => role !== 'tool' && !tool_calls))

  const tools = [{ name: 'read_example', description: 'Xem một ví dụ.', schema: z.object({}) }]
  const empty = { shopId: shop.id, conversationId: 'empty', text: 'Lượt hiện tại', budget }
  const bare = await assembleContext({ ...empty, tools })
  assert(bare.estimatedTokens > (await assembleContext(empty)).estimatedTokens)
  const capped = await assembleContext({
    shopId: shop.id, conversationId, text: 'Lượt hiện tại', tools,
    budget: { ...budget, totalTokens: bare.estimatedTokens + budget.reserveTokens },
  })
  assert.equal(capped.historyTurns, 0)
  assert(capped.droppedTurns > 0)
  assert.equal(capped.messages.at(-1).content, 'Lượt hiện tại')
})
