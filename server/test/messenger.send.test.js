import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { setTimeout } from 'node:timers/promises'
import jwt from 'jsonwebtoken'

process.env.NODE_ENV = 'test'
process.env.LOG_LEVEL = 'fatal'
process.env.JWT_SECRET = 'messenger-test-jwt'
process.env.FB_APP_SECRET = 'messenger-test-app-secret'
process.env.FB_PAGE_ACCESS_TOKEN = 'messenger-test-fallback'
process.env.APP_ENCRYPTION_KEY = randomUUID()
process.env.AI_MOCK = 'true'
process.env.AI_MOCK_SCRIPT = ''
process.env.PROACTIVE_ENABLED = 'true'

const { createShop, createUser, dbAvailable, dropShops, pool } = await import('../test-support/db.js')
const { createApp } = await import('../src/app.js')
const { registerMessengerHandlers } = await import('../src/services/messenger/messenger.service.js')
const { encryptSecret } = await import('../src/lib/secrets.js')
const customerRepo = await import('../src/repositories/messenger/customer.repository.js')
const conversationRepo = await import('../src/repositories/messenger/conversation.repository.js')
const messageRepo = await import('../src/repositories/messenger/message.repository.js')
const { stageBotDraft } = await import('../src/services/messenger/draft.service.js')
const { makeStep } = await import('../src/services/assistant/steps.js')
const { createStep, insertMessage, getLogs } = await import('../src/services/assistant/store.js')
const { withTransaction } = await import('../src/repositories/database.js')
const { scanProactive, loadProactive } = await import('../src/services/assistant/proactive.service.js')
const { queryData } = await import('../src/services/assistant/query-data.service.js')

const localFetch = globalThis.fetch
let server
let base
let unregister

before(async () => {
  if (!(await dbAvailable())) return
  unregister = registerMessengerHandlers()
  server = createApp().listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  unregister?.()
  if (server) await new Promise((resolve) => server.close(resolve))
  await pool.end()
})

function mockMeta(t, respond = () => Response.json({ message_id: randomUUID() })) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(new URL(url).hostname, 'graph.facebook.com')
    const call = { url: new URL(url), headers: init.headers, body: JSON.parse(init.body) }
    calls.push(call)
    return respond(call)
  })
  return calls
}

async function makeOwner(t, fields = {}) {
  const pageToken = randomUUID()
  const shop = await createShop('Messenger test', {
    fb_page_id: randomUUID(), fb_page_token: encryptSecret(pageToken), ...fields,
  })
  t.after(async () => {
    await pool.query('DELETE FROM assistant_action_log WHERE shop_id = $1', [shop.id])
    await pool.query('DELETE FROM assistant_steps WHERE shop_id = $1', [shop.id])
    await dropShops(shop.id)
  })
  const user = await createUser(shop.id, `${randomUUID()}@example.test`)
  const token = jwt.sign({ shopId: shop.id }, process.env.JWT_SECRET, { subject: user.id })
  return { shop, user, token, pageToken, psid: randomUUID() }
}

async function startConversation(owner, timestamp, pageId = owner.shop.fb_page_id) {
  const { shop, psid } = owner
  const customer = await customerRepo.upsertByPsid(shop.id, { psid })
  const conversation = await conversationRepo.ensureForCustomer(shop.id, customer.id)
  const mid = randomUUID()
  await messageRepo.createAt(shop.id, {
    conversationId: conversation.id, mid, role: 'user', content: 'Khách hỏi hàng',
    createdAt: timestamp, messengerPageId: pageId,
  })
  return { conversationId: conversation.id, mid }
}

async function makeDraft(owner, timestamp = new Date(Date.now() - 1000)) {
  const { conversationId, mid } = await startConversation(owner, timestamp)
  const staged = await stageBotDraft({
    shopId: owner.shop.id, conversationId, pageId: owner.shop.fb_page_id, inboundMid: mid, content: 'Nội dung nháp',
  })
  assert.equal(staged.drafted, true)
  return staged.draft
}

async function act(owner, id, action, body) {
  const response = await localFetch(`${base}/api/messenger/drafts/${id}/${action}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${owner.token}`, ...(body && { 'Content-Type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  })
  return { status: response.status, ...(await response.json()) }
}

async function inbox(owner, { path = '', method = 'GET', body } = {}) {
  const response = await localFetch(`${base}/api/messenger/conversations${path}`, {
    method,
    headers: { ...(owner && { Authorization: `Bearer ${owner.token}` }), ...(body && { 'Content-Type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  })
  return { status: response.status, ...(await response.json()) }
}

function postWebhook(owner, { mid = randomUUID(), valid = true, stamp = Date.now() } = {}) {
  const page = owner.shop.fb_page_id
  const raw = JSON.stringify({
    object: 'page',
    entry: [{
      id: page, time: Date.now(),
      messaging: [{
        sender: { id: owner.psid }, recipient: { id: page }, timestamp: stamp,
        message: { mid, text: 'Shop còn hàng không?' },
      }],
    }],
  })
  const signature = createHmac('sha256', process.env.FB_APP_SECRET).update(raw).digest('hex')
  return localFetch(`${base}/webhooks/messenger`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': `sha256=${valid ? signature : '0'.repeat(64)}` },
    body: raw,
  })
}

async function draftRows(shopId) {
  return (await pool.query('SELECT * FROM messenger_outbox WHERE shop_id = $1 ORDER BY created_at, id', [shopId])).rows
}

async function waitFor(check) {
  for (let i = 0; i < 80; i += 1) {
    const result = await check()
    if (result) return result
    await setTimeout(25)
  }
  assert.fail('Messenger webhook did not finish')
}

async function watchInbox(owner, signal, events) {
  const response = await localFetch(`${base}/api/assistant/stream`, {
    signal, headers: { Authorization: `Bearer ${owner.token}` },
  })
  assert.equal(response.status, 200)
  let pending = ''
  try {
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      pending += chunk
      const frames = pending.split('\n\n')
      pending = frames.pop()
      for (const frame of frames) {
        if (frame.startsWith('event: snapshot\n')) events.ready = true
        if (frame.startsWith('event: messenger\n')) events.items.push(JSON.parse(frame.split('\ndata: ')[1]))
      }
    }
  } catch (error) {
    if (!signal.aborted) throw error
  }
}

test('cửa hàng thiếu token riêng không gửi qua token dùng chung', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t, { fb_page_token: null })
  const draft = await makeDraft(owner)
  const calls = mockMeta(t)
  const result = await act(owner, draft.id, 'approve')
  assert.equal(result.draft.status, 'FAILED')
  assert.equal(result.draft.failureReason, 'NOT_CONFIGURED')
  assert.equal(calls.length, 0)
})

test('webhook có chữ ký chỉ soạn nháp, chủ shop sửa rồi duyệt mới gửi', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const calls = mockMeta(t, () => Response.json({ message_id: 'meta-confirmed-id' }))
  const mid = randomUUID()
  assert.equal((await postWebhook(owner, { mid, valid: false })).status, 403)
  assert.equal((await draftRows(owner.shop.id)).length, 0)
  assert.equal((await postWebhook(owner, { mid })).status, 200)

  const draft = await waitFor(async () => (await draftRows(owner.shop.id))[0])
  assert.equal(draft.status, 'DRAFT')
  assert.equal(draft.source, 'bot')
  assert.equal(calls.length, 0)
  const beforeApproval = await messageRepo.listByConversation(owner.shop.id, draft.conversation_id)
  assert.deepEqual(beforeApproval.map((row) => row.role), ['user'])

  const content = ' Dạ shop còn hàng ạ. '
  const result = await act(owner, draft.id, 'approve', { content })
  assert.equal(result.status, 200)
  assert.equal(result.draft.status, 'SENT')
  assert.equal(result.draft.approvedBy, owner.user.id)
  assert.equal(result.draft.metaMessageId, 'meta-confirmed-id')
  for (const key of ['psid', 'token', 'dedupeKey', 'pageId']) assert.equal(Object.hasOwn(result.draft, key), false)
  assert.equal(calls.length, 1)
  assert.ok(calls[0].url.pathname.endsWith(`/${owner.shop.fb_page_id}/messages`))
  assert.deepEqual([...calls[0].url.searchParams.keys()].filter((key) => key !== 'appsecret_proof'), [])
  assert.equal(calls[0].headers.Authorization, `Bearer ${owner.pageToken}`)
  assert.deepEqual(calls[0].body, {
    recipient: { id: owner.psid }, messaging_type: 'RESPONSE', message: { text: content.trim() },
  })

  const sent = await messageRepo.findByMid(owner.shop.id, 'meta-confirmed-id')
  assert.equal(sent.role, 'assistant')
  assert.equal(sent.content, content.trim())
  assert.equal((await act(owner, draft.id, 'approve', { content: 'Yêu cầu lặp' })).draft.content, content.trim())
  assert.equal(calls.length, 1)
})

test('SSE Messenger báo sau khi lưu và chỉ báo cho đúng cửa hàng', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const other = await makeOwner(t)
  const streams = new AbortController()
  const ownEvents = { ready: false, items: [] }
  const otherEvents = { ready: false, items: [] }
  const readers = Promise.all([watchInbox(owner, streams.signal, ownEvents), watchInbox(other, streams.signal, otherEvents)])
  mockMeta(t)
  try {
    // Both streams are open before the webhook. The unrelated stream must receive no update.
    await waitFor(() => ownEvents.ready && otherEvents.ready)
    assert.equal((await postWebhook(owner)).status, 200)
    await waitFor(() => ownEvents.items.some((event) => event.change === 'draft'))
    const [inbound, draft] = ownEvents.items
    assert.deepEqual(inbound, { conversationId: draft.conversationId, change: 'inbound' })
    assert.deepEqual(draft, { conversationId: inbound.conversationId, change: 'draft' })
    const timeline = await inbox(owner, { path: `/${inbound.conversationId}/messages` })
    assert(timeline.items.some((item) => item.role === 'user'))
    const pending = timeline.items.find((item) => item.status === 'DRAFT')
    assert(pending)
    await inbox(owner, { path: `/${inbound.conversationId}`, method: 'PATCH', body: { aiPaused: true } })
    assert.equal((await act(owner, pending.id, 'approve')).draft.status, 'SENT')
    await waitFor(() => ownEvents.items.filter((event) => event.change === 'delivery').length === 3)
    assert.deepEqual(ownEvents.items.map(({ change }) => change), ['inbound', 'draft', 'pause', 'delivery', 'delivery', 'delivery'])
    assert.deepEqual(otherEvents.items, [])
  } finally {
    streams.abort()
    await readers
  }
})

test('hai lượt duyệt đồng thời chỉ gửi một lần bằng nội dung duyệt đầu tiên', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const draft = await makeDraft(owner)
  const sending = Promise.withResolvers()
  const deliver = Promise.withResolvers()
  const calls = mockMeta(t, () => { sending.resolve(); return deliver.promise })
  const first = act(owner, draft.id, 'approve', { content: 'Nội dung duyệt lần đầu' })
  try {
    const reachedProvider = await Promise.race([sending.promise.then(() => true), first.then(() => false)])
    assert.equal(reachedProvider, true, 'yêu cầu đầu phải tới Meta')
    const second = await act(owner, draft.id, 'approve', { content: 'Nội dung từ tab thứ hai' })
    assert.equal(second.draft.status, 'SENDING')
    assert.equal(second.draft.content, 'Nội dung duyệt lần đầu')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].headers.Authorization, `Bearer ${owner.pageToken}`)
  } finally {
    deliver.resolve(Response.json({ message_id: randomUUID() }))
  }
  assert.equal((await first).draft.status, 'SENT')
})

test('khác shop nhận 404 và từ chối không gửi', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const other = await makeOwner(t)
  const draft = await makeDraft(owner)
  const calls = mockMeta(t)
  assert.equal((await act(other, draft.id, 'approve')).status, 404)
  assert.equal((await act(other, draft.id, 'reject')).status, 404)
  assert.equal((await act(owner, draft.id, 'approve', { recipient: 'fake' })).status, 400)
  assert.equal((await act(owner, draft.id, 'approve', { content: '  ' })).status, 400)
  assert.equal((await act(owner, draft.id, 'reject')).draft.status, 'REJECTED')
  assert.equal((await act(owner, draft.id, 'approve')).draft.status, 'REJECTED')
  assert.equal(calls.length, 0)
})

test('chặn ngoài cửa sổ 24 giờ kể cả webhook cũ vừa tới và tin mô phỏng mới hơn', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const calls = mockMeta(t)
  const stamp = Date.now() - 25 * 60 * 60 * 1000
  assert.equal((await postWebhook(owner, { stamp })).status, 200)
  const expired = await waitFor(async () => (await draftRows(owner.shop.id))[0])
  await startConversation(owner, new Date(), null)
  const result = await act(owner, expired.id, 'approve')
  assert.equal(result.draft.status, 'EXPIRED')
  assert.equal(result.draft.failureReason, 'WINDOW_CLOSED')
  assert.equal(calls.length, 0)
})

test('nháp mới thay nháp cũ, bản nháp đến trễ không thay ngược lại', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const calls = mockMeta(t)
  const first = await makeDraft(owner, new Date(Date.now() - 2000))
  const oldPending = await startConversation(owner, new Date(Date.now() - 1500))
  const second = await makeDraft(owner)
  const stale = await stageBotDraft({
    shopId: owner.shop.id, conversationId: oldPending.conversationId, pageId: owner.shop.fb_page_id,
    inboundMid: oldPending.mid, content: 'Nháp đến trễ',
  })
  assert.deepEqual(stale, { drafted: false, reason: 'stale_inbound' })
  const [older, newer] = await draftRows(owner.shop.id)
  assert.equal(older.id, first.id)
  assert.equal(older.status, 'REJECTED')
  assert.equal(older.failure_reason, 'SUPERSEDED')
  assert.equal(newer.id, second.id)
  assert.equal(newer.status, 'DRAFT')
  assert.equal(calls.length, 0)
})

test('đổi Page sau khi soạn nháp thì không gửi bằng Page mới', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const draft = await makeDraft(owner)
  const calls = mockMeta(t)
  await pool.query('UPDATE shops SET fb_page_id = $2 WHERE id = $1', [owner.shop.id, randomUUID()])
  const result = await act(owner, draft.id, 'approve')
  assert.equal(result.draft.status, 'FAILED')
  assert.equal(result.draft.failureReason, 'PAGE_CHANGED')
  assert.equal(calls.length, 0)
})

for (const [label, respond, expected, reason] of [
  ['Meta từ chối', () => Response.json({ error: { code: 190, message: 'private provider details' } }, { status: 400 }), 'FAILED', 'META_190'],
  ['mạng lỗi', () => { throw new TypeError('offline') }, 'UNKNOWN', 'META_RESPONSE_UNAVAILABLE'],
  ['quá thời gian', () => { throw new DOMException('timeout', 'TimeoutError') }, 'UNKNOWN', 'META_TIMEOUT'],
  ['Meta lỗi máy chủ', () => Response.json({ error: { code: 2 } }, { status: 500 }), 'UNKNOWN', 'META_UNCONFIRMED'],
  ['Meta không trả mã tin', () => Response.json({ recipient_id: 'psid' }), 'UNKNOWN', 'META_UNCONFIRMED'],
]) {
  test(`${label}: lưu ${expected}, không ghi vào hội thoại và không tự gửi lại`, async (t) => {
    if (!base) return t.skip('PostgreSQL không truy cập được')
    const owner = await makeOwner(t)
    const draft = await makeDraft(owner)
    const calls = mockMeta(t, respond)
    const result = await act(owner, draft.id, 'approve')
    assert.equal(result.draft.status, expected)
    assert.equal(result.draft.failureReason, reason)
    assert.equal(result.draft.metaMessageId, null)
    assert.equal((await act(owner, draft.id, 'approve')).draft.status, expected)
    assert.equal(calls.length, 1)
    if (reason === 'META_190') {
      const connection = (await pool.query('SELECT fb_page_token_state FROM shops WHERE id = $1', [owner.shop.id])).rows[0]
      assert.equal(connection.fb_page_token_state, 'invalid')
      assert.match(result.draft.failureMessage, /mã 190/)
      assert.equal((await act(owner, draft.id, 'retry')).status, 503)
      assert.equal(calls.length, 1)
    }
    const transcript = await messageRepo.listByConversation(owner.shop.id, draft.conversation_id)
    assert.deepEqual(transcript.map((row) => row.role), ['user'])
  })
}

test('lượt gửi bị gián đoạn được hiển thị là không rõ, không gọi lại Meta', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const draft = await makeDraft(owner)
  const calls = mockMeta(t)
  await pool.query(
    `UPDATE messenger_outbox SET status = 'SENDING', approved_by = $2, approved_at = now(),
       updated_at = now() - interval '5 minutes' WHERE id = $1`,
    [draft.id, owner.user.id],
  )
  const result = await act(owner, draft.id, 'approve')
  assert.equal(result.draft.status, 'UNKNOWN')
  assert.equal(result.draft.failureReason, 'SEND_INTERRUPTED')
  assert.equal(calls.length, 0)
})

test('hộp thư giới hạn 20 dòng, cách ly cửa hàng và chỉ trả dữ liệu hiển thị', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const other = await makeOwner(t)
  const draft = await makeDraft(owner)
  const { conversationId } = await startConversation(other, new Date())
  const path = `/${draft.conversation_id}/messages`
  assert.equal((await inbox(null)).status, 401)
  assert.equal((await inbox(other, { path })).status, 404)
  assert.equal((await inbox(other, { path: `/${draft.conversation_id}`, method: 'PATCH', body: { aiPaused: true } })).status, 404)
  assert.equal((await inbox(other, { path, method: 'POST', body: { content: 'Foreign shop', requestId: randomUUID() } })).status, 404)
  const list = await inbox(owner)
  const thread = list.items.find((row) => row.id === draft.conversation_id)
  assert.ok(thread)
  assert.equal(thread.pendingDrafts, 1)
  assert.equal(thread.lastMessage, 'Khách hỏi hàng')
  assert.equal(list.items.some((row) => row.id === conversationId), false)
  const first = (await inbox(owner, { path })).items
  assert.deepEqual(first.map((line) => line.status), [null, 'DRAFT'])
  assert.equal(JSON.stringify({ list, first }).includes(owner.psid), false)
  assert.equal(JSON.stringify({ list, first }).includes(owner.pageToken), false)
  await pool.query(
    "INSERT INTO messages (conversation_id, role, content) SELECT $1, 'user', 'Tin mới' FROM generate_series(1,25)",
    [draft.conversation_id],
  )
  const latest = (await inbox(owner, { path })).items
  assert.equal(latest.length, 20)
  assert.equal(latest.find((line) => line.status === 'DRAFT').id, draft.id)
})

test('hộp thư không để tin shop đẩy tin khách ra ngoài và tải thêm được tin cũ', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const { conversationId } = await startConversation(owner, new Date())
  const path = `/${conversationId}/messages`
  // 25 câu trả lời cũ của shop, sau đó khách nhắn thêm 5 tin mới hơn.
  await pool.query(
    `INSERT INTO messages (conversation_id, role, content, created_at)
     SELECT $1, 'assistant', 'Shop trả lời ' || n, now() - interval '2 hours' + n * interval '1 second' FROM generate_series(1,25) n`,
    [conversationId],
  )
  await pool.query(
    `INSERT INTO messages (conversation_id, role, content, created_at)
     SELECT $1, 'user', 'Khách nhắn ' || n, now() + n * interval '1 millisecond' FROM generate_series(1,5) n`,
    [conversationId],
  )
  const latest = await inbox(owner, { path })
  assert.equal(latest.items.length, 20)
  assert.equal(latest.hasMore, true)
  assert.deepEqual(latest.items.slice(-5).map((line) => line.content), [1, 2, 3, 4, 5].map((n) => `Khách nhắn ${n}`))
  const all = await inbox(owner, { path: `${path}?limit=40` })
  assert.equal(all.items.length, 31)
  assert.equal(all.hasMore, false)
  assert.equal(all.items.filter((line) => line.role === 'user').length, 6)
  assert.equal((await inbox(owner, { path: `${path}?limit=31` })).hasMore, false)
  assert.equal((await inbox(owner, { path: `${path}?limit=30` })).hasMore, true)
  for (const bad of ['limit=5', 'limit=1001', 'limit=abc', 'page=2']) {
    assert.equal((await inbox(owner, { path: `${path}?${bad}` })).status, 400, bad)
  }
})

test('chỗ giá cần tra lại không được gửi cho khách', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const draft = await makeDraft(owner)
  const calls = mockMeta(t)
  await pool.query("UPDATE messenger_outbox SET content = 'Ví giá [giá cũ, cần tra lại] ạ.' WHERE id = $1", [draft.id])
  assert.equal((await act(owner, draft.id, 'approve')).status, 400)
  const path = `/${draft.conversation_id}/messages`
  const body = { content: 'Giá [giá cũ, cần tra lại]', requestId: randomUUID() }
  assert.equal((await inbox(owner, { path, method: 'POST', body })).status, 400)
  assert.equal(calls.length, 0)
  assert.equal((await act(owner, draft.id, 'approve', { content: 'Ví giá 160.000 ₫ ạ.' })).draft.status, 'SENT')
  assert.equal(calls.length, 1)
})

test('tin chủ tự gõ dùng đường gửi chung và chống trùng theo mã yêu cầu', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const { conversationId } = await startConversation(owner, new Date(Date.now() - 1000))
  const calls = mockMeta(t)
  const path = `/${conversationId}/messages`
  const body = { content: 'Tin chủ tự gõ', requestId: randomUUID() }
  const send = () => inbox(owner, { path, method: 'POST', body })
  const responses = await Promise.all([send(), send()])
  assert.ok(responses.every((response) => response.status === 200))
  assert.equal((await send()).draft.status, 'SENT')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].body.recipient.id, owner.psid)
  assert.equal((await inbox(owner, { path, method: 'POST', body: { ...body, content: 'Nội dung khác' } })).status, 409)
  const { items } = await inbox(owner, { path })
  assert.equal(items.filter((line) => line.content === body.content).length, 1)
  assert.equal(items.find((line) => line.source === 'owner').status, 'SENT')
})

test('chỉ thử lại thủ công khi gửi lỗi rõ ràng và mỗi lần lỗi có một lần gửi kế tiếp', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const draft = await makeDraft(owner)
  const calls = mockMeta(t, () => calls.length === 1
    ? Response.json({ error: { code: 613 } }, { status: 400 })
    : Response.json({ message_id: randomUUID() }))
  assert.equal((await act(owner, draft.id, 'approve')).draft.status, 'FAILED')
  const path = `/${draft.conversation_id}/messages`
  const before = await inbox(owner, { path })
  assert.equal(before.items.find((line) => line.id === draft.id).canRetry, true)
  const sent = await act(owner, draft.id, 'retry')
  assert.equal(sent.draft.status, 'SENT')
  assert.equal((await act(owner, draft.id, 'retry')).draft.id, sent.draft.id)
  assert.equal((await act(owner, sent.draft.id, 'retry')).status, 409)
  assert.equal(calls.length, 2)
  const after = await inbox(owner, { path })
  assert.equal(after.items.find((line) => line.id === draft.id).canRetry, false)
})

async function recordAssistantStep(owner) {
  const actions = [{ tool: 'send_customer_message', input: { text: 'Nội dung AI gợi ý', conversationId: null } }]
  const view = makeStep(actions)
  await withTransaction(async (db) => {
    const message = { id: randomUUID(), role: 'assistant', blocks: [view] }
    await insertMessage(owner.shop.id, 'hub', message, db)
    await createStep(owner.shop.id, 'hub', message.id, { view, actions }, db)
  })
  return view.stepId
}

async function actStep(owner, id, action, body = {}) {
  const response = await localFetch(`${base}/api/assistant/steps/${id}/${action}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${owner.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return { status: response.status, ...(await response.json()) }
}

test('chat chỉ gửi nội dung chủ shop đã duyệt sau commit và không gửi trùng', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const foreign = await makeOwner(t)
  const { conversationId } = await startConversation(owner, new Date(Date.now() - 1000))
  const otherConversation = await startConversation(foreign, new Date(Date.now() - 1000))
  const stepId = await recordAssistantStep(owner)
  const approved = { messageDraft: { conversationId, text: 'Đơn của bạn đang được giao.' } }
  const received = []
  const calls = mockMeta(t, async () => {
    received.push(...await draftRows(owner.shop.id))
    return Response.json({ message_id: randomUUID() })
  })
  assert.equal((await actStep(foreign, stepId, 'approve', approved)).status, 404)
  assert.equal((await actStep(owner, stepId, 'approve')).status, 400)
  assert.equal((await actStep(owner, stepId, 'approve', {
    messageDraft: { ...approved.messageDraft, conversationId: otherConversation.conversationId },
  })).status, 404)
  assert.deepEqual(await draftRows(owner.shop.id), [])
  assert.equal(calls.length, 0)
  await Promise.all([actStep(owner, stepId, 'approve', approved), actStep(owner, stepId, 'approve', approved)])
  const final = await actStep(owner, stepId, 'approve')
  assert.equal(final.deliveryStatus, 'SENT')
  assert.equal(calls.length, 1)
  assert.equal(calls[0].body.message.text, approved.messageDraft.text)
  assert.equal(calls[0].body.recipient.id, owner.psid)
  assert.equal(received[0].status, 'SENDING')
  assert.equal(received[0].source, 'assistant')
  assert.equal((await actStep(owner, stepId, 'undo')).status, 409)
  const data = await queryData({ entity: 'messenger_drafts', fields: ['status', 'content'] }, { shopId: owner.shop.id })
  assert.equal(data.rows[0][0], 'Đã gửi')
  assert.doesNotMatch(JSON.stringify(data.modelRows), /đang được giao/)
  assert.deepEqual((await queryData({ entity: 'messenger_drafts', fields: ['status'] }, { shopId: foreign.shop.id })).rows, [])
  assert.doesNotMatch(JSON.stringify(await getLogs(owner.shop.id, stepId)), /đang được giao/)
})

test('chat báo Meta lỗi và kết quả thiếu xác nhận theo trạng thái thật', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const { conversationId } = await startConversation(owner, new Date(Date.now() - 1000))
  const calls = mockMeta(t, () => calls.length === 1
    ? Response.json({ error: { code: 551 } }, { status: 400 })
    : Response.json({ recipient_id: owner.psid }))
  const approved = { messageDraft: { conversationId, text: 'Shop đang kiểm tra.' } }
  const failed = await recordAssistantStep(owner)
  const rejection = await actStep(owner, failed, 'approve', approved)
  assert.equal(rejection.deliveryStatus, 'FAILED')
  assert.match(rejection.message, /mã 551/)
  const unknown = await recordAssistantStep(owner)
  assert.equal((await actStep(owner, unknown, 'approve', approved)).deliveryStatus, 'UNKNOWN')
  assert.equal((await actStep(owner, unknown, 'approve')).deliveryStatus, 'UNKNOWN')
  assert.equal(calls.length, 2)
})

test('nhắc bản nháp bot đúng cửa hàng và tự hết khi từ chối', async (t) => {
  if (!base) return t.skip('PostgreSQL không truy cập được')
  const owner = await makeOwner(t)
  const other = await makeOwner(t)
  const draft = await makeDraft(owner)
  await scanProactive(owner.shop.id, { opened: true, force: true })
  await scanProactive(other.shop.id, { opened: true, force: true })
  const view = await loadProactive(owner.shop.id)
  assert.equal(view.notices[0].headline, 'Có 1 tin khách chờ duyệt')
  assert.equal(view.notices[0].target.page, 'messenger')
  assert.equal((await loadProactive(other.shop.id)).notices.length, 0)
  await scanProactive(owner.shop.id, { opened: true, force: true })
  assert.equal((await loadProactive(owner.shop.id)).notices.length, 1)
  await act(owner, draft.id, 'reject')
  await scanProactive(owner.shop.id, { opened: true, force: true })
  assert.equal((await loadProactive(owner.shop.id)).notices.length, 0)
})
