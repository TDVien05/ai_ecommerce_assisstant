import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'

process.env.NODE_ENV = 'test'
process.env.LOG_LEVEL = 'fatal'
process.env.JWT_SECRET = randomUUID()
process.env.APP_ENCRYPTION_KEY = randomUUID()
process.env.FB_PAGE_ACCESS_TOKEN = randomUUID()

const { createShop, dbAvailable, dropShops, pool } = await import('../test-support/db.js')
const { encryptSecret } = await import('../src/lib/secrets.js')
const { findByMid } = await import('../src/repositories/messenger/message.repository.js')
const { backfillShop } = await import('../src/services/messenger/history.service.js')
const graph = await import('../src/services/messenger/graph.client.js')

let postgresReady
before(async () => { postgresReady = await dbAvailable() })
after(() => pool.end())

async function makeShop(t, fields = {}) {
  const token = randomUUID()
  const shop = await createShop('Messenger history test', {
    fb_page_id: randomUUID(), fb_page_token: encryptSecret(token), ...fields,
  })
  t.after(() => dropShops(shop.id))
  return { id: shop.id, pageId: shop.fb_page_id, token }
}

test('cửa hàng không có token giải mã được không gọi Graph dù biến cũ vẫn được đặt', async (t) => {
  if (!postgresReady) return t.skip('PostgreSQL không truy cập được')
  const missing = await makeShop(t, { fb_page_token: null })
  const unreadable = await makeShop(t, { fb_page_token: randomUUID() })
  const unconnected = await makeShop(t, { fb_page_id: null, fb_page_token: null })
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Không được gọi Graph API'))

  for (const shop of [missing, unreadable, unconnected]) {
    await assert.rejects(backfillShop(shop.id), { code: 'NOT_CONFIGURED' })
  }
  assert.equal(fetch.mock.callCount(), 0)
})

test('nhập lịch sử của hai cửa hàng chỉ dùng token mã hóa của đúng Trang', async (t) => {
  if (!postgresReady) return t.skip('PostgreSQL không truy cập được')
  const shops = await Promise.all([makeShop(t), makeShop(t)])
  const requests = new Map()
  for (const shop of shops) {
    shop.conversation = randomUUID()
    shop.mid = randomUUID()
    shop.psid = randomUUID()
    requests.set(`/${shop.pageId}/conversations`, { shop, payload: { data: [{
      id: shop.conversation, participants: { data: [{ id: shop.pageId }, { id: shop.psid }] },
    }] } })
    requests.set(`/${shop.conversation}`, { shop, payload: { messages: { data: [{ id: shop.mid }] } } })
    requests.set(`/${shop.mid}`, { shop, payload: {
      id: shop.mid, from: { id: shop.psid }, created_time: new Date().toISOString(), message: randomUUID(),
    } })
  }
  const fetch = t.mock.method(globalThis, 'fetch', (input, init) => {
    const url = new URL(input)
    assert.equal(url.hostname, 'graph.facebook.com')
    const { shop, payload } = requests.get(url.pathname.replace(/^\/[^/]+/, ''))
    assert.equal(init.headers.Authorization, `Bearer ${shop.token}`)
    assert.equal(url.searchParams.has('access_token'), false)
    return Response.json(payload)
  })

  await assert.rejects(backfillShop(shops[0].id, { expectedPageId: shops[1].pageId }), { code: 'BAD_REQUEST' })
  assert.equal(fetch.mock.callCount(), 0)

  for (const shop of shops) {
    assert.deepEqual(await backfillShop(shop.id), { conversations: 1, saved: 1, skipped: 0, failed: 0, expired: 0 })
    assert.equal((await findByMid(shop.id, shop.mid)).role, 'user')
  }
  assert.equal(await findByMid(shops[0].id, shops[1].mid), null)
  assert.equal(await findByMid(shops[1].id, shops[0].mid), null)
  assert.equal(fetch.mock.callCount(), 6)
})

test('Graph yêu cầu truyền token cho từng lượt gọi', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => assert.fail('Không được gọi Graph API'))
  await assert.rejects(graph.listConversations({ pageId: '1' }), { code: 'NOT_CONFIGURED' })
  await assert.rejects(graph.listMessageIds({ conversationId: '1' }), { code: 'NOT_CONFIGURED' })
  await assert.rejects(graph.getMessage({ messageId: '1' }), { code: 'NOT_CONFIGURED' })
  assert.equal(fetch.mock.callCount(), 0)
})

test('lệnh nhập lịch sử từ chối tham số token mà không in giá trị', () => {
  const script = fileURLToPath(new URL('../scripts/backfill-messenger-history.js', import.meta.url))
  const secret = randomUUID()
  assert.throws(() => execFileSync(process.execPath, [script, '--shop', randomUUID(), '--token', secret], {
    encoding: 'utf8', stdio: 'pipe',
  }), (error) => {
    assert.equal(error.status, 1)
    assert.match(error.stderr, /Dùng --shop/)
    for (const output of [error.stdout, error.stderr]) assert.equal(output.includes(secret), false)
    return true
  })
})
