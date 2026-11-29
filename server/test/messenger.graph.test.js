// Graph client: appsecret_proof on every call and Meta's reason in the error shown to the owner.
process.env.NODE_ENV = 'test'
process.env.LOG_LEVEL = 'fatal'
process.env.JWT_SECRET = 'test-secret-only'
process.env.DATABASE_URL ??= 'postgres://unused/unused'
process.env.FB_APP_SECRET = 'graph-test-secret'

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'

const graph = await import('../src/services/messenger/graph.client.js')
const token = 'EAAtest' + 'x'.repeat(40)
const proof = createHmac('sha256', 'graph-test-secret').update(token).digest('hex')

test('appSecretProof là HMAC-SHA256 của token với app secret', () => {
  assert.equal(graph.appSecretProof(token), proof)
  assert.equal(graph.appSecretProof(token, ''), null)
})

test('kiểm tra token gửi appsecret_proof và trả id của Trang', async (t) => {
  const seen = []
  t.mock.method(globalThis, 'fetch', async (url) => { seen.push(new URL(String(url))); return Response.json({ id: '110055295329636' }) })
  assert.equal(await graph.readPageIdentity(token), '110055295329636')
  assert.equal(seen[0].pathname.endsWith('/me'), true)
  assert.equal(seen[0].searchParams.get('appsecret_proof'), proof)
  assert.equal(seen[0].searchParams.has('access_token'), false)
})

test('Meta từ chối: thông báo có mã và lý do của Meta, không lộ token', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { message: `Invalid OAuth access token - Cannot parse access token ${token}`, code: 190, error_subcode: 460 } }, { status: 400 }))
  await assert.rejects(graph.readPageIdentity(token), (error) => {
    assert.match(error.message, /mã 190\/460/)
    assert.match(error.message, /Invalid OAuth access token/)
    assert.equal(error.message.includes(token), false)
    return true
  })
})

test('token thiếu pages_read_engagement: nói rõ quyền cần cấp', async (t) => {
  const message = "(#100) Object does not exist, cannot be loaded due to missing permission or reviewable feature, or does not support this operation. This endpoint requires the 'pages_read_engagement' permission or the 'Page Public Content Access' feature."
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { message, code: 100 } }, { status: 400 }))
  await assert.rejects(graph.readPageIdentity(token), (error) => {
    assert.equal(error.code, 'BAD_REQUEST')
    for (const name of ['pages_messaging', 'pages_manage_metadata', 'pages_read_engagement']) {
      assert.ok(error.message.includes(name), name)
    }
    return true
  })
})

test('gửi tin cũng kèm appsecret_proof', async (t) => {
  const seen = []
  t.mock.method(globalThis, 'fetch', async (url) => { seen.push(new URL(String(url))); return Response.json({ message_id: 'm_1' }) })
  const result = await graph.sendText({ pageId: '110055295329636', psid: '1', text: 'Chào bạn', token })
  assert.deepEqual(result, { to: 'SENT', metaId: 'm_1' })
  assert.equal(seen[0].searchParams.get('appsecret_proof'), proof)
})
