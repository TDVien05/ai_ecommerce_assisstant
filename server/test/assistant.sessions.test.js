import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'

test('central chat sessions: history, isolation, deletion and pinned alerts', { skip: !process.env.TEST_DATABASE_URL, timeout: 20000 }, async (t) => {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
  process.env.AI_MOCK = 'true'
  const { pool } = await import('../src/db/pool.js')
  const { env } = await import('../src/config/env.js')
  const { createApp } = await import('../src/app.js')
  const { snapshot } = await import('../src/services/assistant/assistant.service.js')
  const { sessionTitle } = await import('../src/services/assistant/sessions.js')
  const { recentMessages, insertMessage, createStep } = await import('../src/services/assistant/store.js')
  const { acquire, release, typingFor } = await import('../src/services/assistant/events.js')
  const { createAlert, holdAlert } = await import('../src/services/alerts/alerts.service.js')
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api/assistant`
  const shop = randomUUID(), other = randomUUID(), user = randomUUID(), otherUser = randomUUID()
  const call = (method, url, body, shopId = shop, userId = user) => fetch(base + url, {
    method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt.sign({ shopId }, env.JWT_SECRET, { subject: userId })}` },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const idle = async () => { for (let i = 0; i < 200 && typingFor(shop).length; i++) await new Promise((resolve) => setTimeout(resolve, 20)) }
  const send = async (conversationId, text) => {
    const response = await call('POST', '/messages', { conversationId, text, attachments: [] })
    assert.equal(response.status, 200)
    const result = await response.json()
    await idle()
    return result
  }
  try {
    await pool.query('INSERT INTO shops (id,name) VALUES ($1,$2),($3,$4)', [shop, 'A', other, 'B'])
    await pool.query('INSERT INTO users (id,shop_id,email,password_hash) VALUES ($1,$2,$3,$4),($5,$6,$7,$8)', [user, shop, `${user}@example.invalid`, 'x', otherUser, other, `${otherUser}@example.invalid`, 'x'])

    await t.test('titles are one short line', () => {
      assert.equal(sessionTitle('  Lãi tuần\nnày? '), 'Lãi tuần này?')
      assert.equal(Array.from(sessionTitle('a'.repeat(200))).length, 60)
      assert.equal(sessionTitle('', 'saoke.csv'), 'Nhập sao kê saoke.csv')
    })

    const first = await send('hub', 'Câu hỏi của phiên A')
    const second = await send('hub', 'Câu hỏi của phiên B')

    await t.test('the first message saves a session; each session keeps its own history', async () => {
      assert.notEqual(first.conversationId, second.conversationId)
      assert.equal(first.session.title, 'Câu hỏi của phiên A')
      const again = await send(first.conversationId, 'Hỏi tiếp trong phiên A')
      assert.equal(again.conversationId, first.conversationId)
      assert.equal(again.session.title, 'Câu hỏi của phiên A')
      const history = JSON.stringify(await recentMessages(shop, second.conversationId))
      assert.ok(history.includes('phiên B') && !history.includes('phiên A'))
      const view = await snapshot(shop)
      assert.deepEqual(view.sessions.map((session) => session.id), [first.conversationId, second.conversationId], 'newest activity first')
      assert.equal(view.conversations[first.conversationId].filter((message) => message.role === 'user').length, 2)
      assert.equal('hub' in view.conversations, false)
      assert.equal((await snapshot(other)).sessions.length, 0)
    })

    await t.test('an open alert is pinned for every session and leaves once handled', async () => {
      const { alert } = await createAlert(shop, { eventKey: `session-${randomUUID()}`, level: 'high', title: 'Đơn cần kiểm tra', reasons: ['Ngân hàng chưa báo tiền vào.'] })
      const pinned = async () => (await snapshot(shop)).conversations.alerts.map((message) => message.id)
      assert.deepEqual(await pinned(), [`notice-${alert.id}`])
      await holdAlert(shop, alert.id)
      assert.deepEqual(await pinned(), [])
    })

    await t.test('deleting hides the session, drops waiting proposals and stays inside the shop', async () => {
      const stepId = randomUUID()
      const view = { type: 'agentStep', stepId, title: 'Đề xuất', state: 'waiting', steps: [], approveLabel: 'Duyệt', undoNote: '' }
      const reply = { id: randomUUID(), role: 'assistant', blocks: [view] }
      await insertMessage(shop, first.conversationId, reply)
      await createStep(shop, first.conversationId, reply.id, { view, actions: [] })

      assert.equal((await call('DELETE', `/sessions/${first.conversationId}`, undefined, other, otherUser)).status, 404)
      assert.equal(acquire(shop, first.conversationId), true)
      assert.equal((await call('DELETE', `/sessions/${first.conversationId}`)).status, 409)
      release(shop, first.conversationId)
      await pool.query("UPDATE assistant_steps SET state='working' WHERE id=$1", [stepId])
      assert.equal((await call('DELETE', `/sessions/${first.conversationId}`)).status, 409)
      assert.ok((await snapshot(shop)).sessions.some((session) => session.id === first.conversationId), 'a refused delete changes nothing')
      await pool.query("UPDATE assistant_steps SET state='waiting' WHERE id=$1", [stepId])

      assert.equal((await call('DELETE', `/sessions/${first.conversationId}`)).status, 204)
      const after = await snapshot(shop)
      assert.deepEqual(after.sessions.map((session) => session.id), [second.conversationId])
      assert.equal(after.conversations[first.conversationId], undefined)
      assert.equal((await pool.query('SELECT state FROM assistant_steps WHERE id=$1', [stepId])).rows[0].state, 'failed')
      assert.equal((await call('POST', `/steps/${stepId}/approve`, {})).status, 409)
      assert.equal((await call('POST', '/messages', { conversationId: first.conversationId, text: 'x', attachments: [] })).status, 404)
      assert.equal((await call('DELETE', `/sessions/${first.conversationId}`)).status, 404)
      assert.ok((await pool.query('SELECT count(*)::int AS n FROM assistant_messages WHERE shop_id=$1 AND conversation_id=$2', [shop, first.conversationId])).rows[0].n > 0, 'messages stay in the database')
    })
  } finally {
    await new Promise((resolve) => server.close(resolve))
    await pool.end()
  }
})
