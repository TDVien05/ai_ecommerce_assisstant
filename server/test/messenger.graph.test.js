// Graph client: validate Page credentials and expose only safe provider diagnostics.
process.env.NODE_ENV = 'test'
process.env.LOG_LEVEL = 'fatal'
process.env.JWT_SECRET = 'test-secret-only'
process.env.DATABASE_URL ??= 'postgres://unused/unused'
process.env.FB_APP_SECRET = 'graph-test-secret'
process.env.FB_APP_ID = '1729'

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
    assert.match(error.message, /hết hạn, bị thu hồi hoặc không hợp lệ/)
    assert.doesNotMatch(error.message, /Invalid OAuth access token/)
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

const pageId = '12345'
const validToken = {
  app_id: process.env.FB_APP_ID, profile_id: pageId, is_valid: true, expires_at: 0,
  scopes: ['pages_messaging', 'pages_manage_metadata'],
}

test('debug_token dùng mã ứng dụng và chỉ gọi /me khi không có profile_id', async (t) => {
  const calls = t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input)
    assert.equal(init.redirect, 'error')
    if (url.pathname.endsWith('/me')) {
      assert.equal(init.headers.Authorization, `Bearer ${token}`)
      return Response.json({ id: pageId })
    }
    assert.ok(url.pathname.endsWith('/debug_token'))
    const appToken = `${process.env.FB_APP_ID}|${process.env.FB_APP_SECRET}`
    assert.equal(url.searchParams.get('input_token'), token)
    assert.equal(url.searchParams.get('access_token'), appToken)
    assert.equal(new Headers(init.headers).has('authorization'), false)
    assert.equal(url.searchParams.get('appsecret_proof'), graph.appSecretProof(appToken))
    return Response.json({ data: { ...validToken, profile_id: undefined } })
  })
  assert.deepEqual(await graph.verifyPageToken(pageId, token), { tokenState: 'valid', expiresAt: null })
  assert.equal(calls.mock.callCount(), 2)
})

for (const [name, values, message] of [
  ['bị thu hồi', { is_valid: false, error: { code: 190, error_subcode: 463, message: token } }, /thu hồi.*mã 190\/463/],
  ['hết hạn', { expires_at: 1 }, /đã hết hạn/],
  ['ứng dụng khác', { app_id: '5' }, /ứng dụng Meta khác/],
  ['Trang khác', { profile_id: '5' }, /Trang Facebook khác/],
  ['thiếu quyền', { scopes: ['pages_messaging'] }, /thiếu quyền pages_manage_metadata/],
  ['quyền chỉ cấp cho Trang khác', { granular_scopes: [{ scope: 'pages_messaging', target_ids: ['5'] }] }, /thiếu quyền pages_messaging/],
]) {
  test(`debug_token từ chối mã ${name}`, async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { ...validToken, ...values } }))
    await assert.rejects(graph.verifyPageToken(pageId, token), (error) => {
      assert.equal(error.code, 'BAD_REQUEST')
      assert.match(error.message, message)
      assert.doesNotMatch(error.message, /EAAtest/)
      return true
    })
    assert.equal(fetch.mock.callCount(), 1)
  })
}

test('debug_token phân biệt lỗi tạm thời', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { code: 613, message: token } }, { status: 429 }))
  await assert.rejects(graph.verifyPageToken(pageId, token), { code: 'MESSENGER_API_FAILED', message: /thử lại sau.*mã 613/ })
})

test('debug_token chấp nhận mã hợp lệ khi Meta không trả hạn', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: { ...validToken, expires_at: undefined } }))
  assert.deepEqual(await graph.verifyPageToken(pageId, token), { tokenState: 'valid', expiresAt: null })
  assert.equal(fetch.mock.callCount(), 1)
})

for (const code of [190, 101, 102]) {
  test(`phân biệt lỗi cấu hình app token cấp gốc ${code}`, async (t) => {
    t.mock.method(globalThis, 'fetch', async () => Response.json({ error: { code, message: token } }, { status: 400 }))
    const assertConfigError = (error) => {
      assert.equal(error.code, 'NOT_CONFIGURED')
      assert.match(error.message, new RegExp(`sai FB_APP_ID hoặc FB_APP_SECRET.*Meta mã ${code}`))
      assert.equal(error.message.includes(token), false)
      return true
    }
    await assert.rejects(graph.verifyPageToken(pageId, token), assertConfigError)
    await assert.rejects(graph.removePageWebhook(pageId), assertConfigError)
  })
}

test('lỗi mạng debug_token không đưa URL có mã truy cập vào lỗi trả về', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => { throw new Error(String(url)) })
  await assert.rejects(graph.verifyPageToken(pageId, token), {
    code: 'MESSENGER_API_FAILED', message: 'Chưa kết nối được với Meta. Bạn thử lại sau.',
  })
})

test('đăng ký webhook xác nhận đúng ứng dụng và đủ trường trước khi báo đã đăng ký', async (t) => {
  const methods = []
  const fields = ['messages', 'messaging_postbacks']
  let complete = false
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input)
    assert.match(url.pathname, new RegExp(`/${pageId}/subscribed_apps$`))
    methods.push(init.method)
    if (init.method === 'DELETE') {
      const appToken = `${process.env.FB_APP_ID}|${process.env.FB_APP_SECRET}`
      assert.equal(url.searchParams.get('access_token'), appToken)
      assert.equal(url.searchParams.get('appsecret_proof'), graph.appSecretProof(appToken))
      assert.equal(new Headers(init.headers).has('authorization'), false)
      assert.equal(init.redirect, 'error')
      return Response.json({ success: true })
    }
    assert.equal(init.headers.Authorization, `Bearer ${token}`)
    assert.equal(url.searchParams.has('access_token'), false)
    if (init.method === 'POST') {
      assert.deepEqual(url.searchParams.get('subscribed_fields').split(','), fields)
      return Response.json({ success: true })
    }
    return Response.json({ data: [
      { id: '9', subscribed_fields: fields },
      { id: process.env.FB_APP_ID, subscribed_fields: complete ? fields : ['messages'] },
    ] })
  })
  await assert.rejects(graph.registerPageWebhook(pageId, token), /chưa xác nhận/)
  complete = true
  await graph.registerPageWebhook(pageId, token)
  await graph.removePageWebhook(pageId)
  assert.deepEqual(methods, ['POST', 'GET', 'POST', 'GET', 'DELETE'])
})

test('lý do gửi tin chỉ dựng từ mã và mã phụ của Meta', () => {
  assert.match(graph.deliveryFailureMessage('META_10'), /quyền pages_messaging.*mã 10/)
  assert.match(graph.deliveryFailureMessage('META_190/463'), /hết hạn.*mã 190\/463/)
  assert.match(graph.deliveryFailureMessage('META_551'), /Người nhận.*mã 551/)
  assert.match(graph.deliveryFailureMessage('META_613'), /giới hạn.*mã 613/)
  assert.match(graph.deliveryFailureMessage('META_10/2018278'), /24 giờ.*mã 10\/2018278/)
})
