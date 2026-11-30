import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, createHmac, randomUUID } from 'node:crypto'
import { setTimeout } from 'node:timers/promises'

process.env.NODE_ENV = 'test'
process.env.LOG_LEVEL = 'fatal'
process.env.FB_APP_SECRET = randomUUID()
process.env.APP_ENCRYPTION_KEY = randomUUID()

const { createShop, dbAvailable, dropShops, pool } = await import('../test-support/db.js')
const { encryptSecret } = await import('../src/lib/secrets.js')
const customers = await import('../src/repositories/messenger/customer.repository.js')
const conversations = await import('../src/repositories/messenger/conversation.repository.js')
const { saveInbound } = await import('../src/services/messenger/messenger.service.js')
const { getConversations, reportProfileImageError } = await import('../src/services/messenger/inbox.service.js')
const { refreshCustomerProfile } = await import('../src/services/messenger/profile.service.js')

after(() => pool.end())

const photo = 'https://test.fbcdn.net/example.png'
const nextPhoto = 'https://test.fbcdn.net/updated.png'
const profile = { first_name: 'Minh', last_name: 'Anh', profile_pic: photo }

async function contact(t, fields = {}) {
  const token = randomUUID()
  const pageId = randomUUID()
  const psid = String(BigInt(`0x${randomBytes(7).toString('hex')}`))
  const shop = await createShop('Profile test', { fb_page_id: pageId, fb_page_token: encryptSecret(token), ...fields })
  t.after(() => dropShops(shop.id))
  const message = await saveInbound({
    shopId: shop.id, psid, mid: randomUUID(), text: 'Xin chào', createdAt: new Date(), messengerPageId: pageId,
  })
  const customer = await customers.findByPsid(shop.id, psid)
  return { shop: shop.id, token, pageId, psid, id: message.conversation_id, customerId: customer.id }
}

function meta(t, owner, respond) {
  return t.mock.method(globalThis, 'fetch', async (url, init) => {
    const request = new URL(url)
    assert.equal(request.hostname, 'graph.facebook.com')
    assert(request.pathname.endsWith(`/${owner.psid}`))
    assert.equal(request.searchParams.get('fields'), 'first_name,last_name,profile_pic')
    assert.equal(request.searchParams.get('appsecret_proof'), createHmac('sha256', process.env.FB_APP_SECRET).update(owner.token).digest('hex'))
    assert.deepEqual([...request.searchParams.keys()].sort(), ['appsecret_proof', 'fields'])
    assert.equal(init.headers.Authorization, `Bearer ${owner.token}`)
    assert.equal(init.redirect, 'error')
    return respond()
  })
}

test('profiles are scoped to the current shop and Page and preserve customer and shipping names', async (t) => {
  if (!await dbAvailable()) return t.skip('PostgreSQL not available')
  const owner = await contact(t)
  const other = await contact(t)
  const demo = await contact(t, { is_demo: true })
  const fetch = meta(t, owner, () => Response.json(profile))
  const refresh = (shop, id, options) => refreshCustomerProfile(shop, id, options)
  assert.equal(await refresh(other.shop, owner.id), false)
  assert.equal(await refresh(demo.shop, demo.id), false)
  assert.equal(await refresh(owner.shop, owner.id, { pageId: other.pageId }), false)
  assert.equal(fetch.mock.callCount(), 0)
  assert.deepEqual(await Promise.all([refresh(owner.shop, owner.id), refresh(owner.shop, owner.id)]).then(values => values.sort()), [false, true])
  assert.equal(fetch.mock.callCount(), 1)
  const [row] = await getConversations(owner.shop)
  assert.equal(row.customerName, 'Minh Anh')
  assert.equal(row.avatarUrl, photo)
  assert(row.avatarVersion instanceof Date)
  assert(!JSON.stringify(row).includes(owner.psid))
  assert.equal((await getConversations(other.shop))[0].avatarUrl, null)
  await reportProfileImageError(other.shop, owner.id, row.avatarVersion.toISOString())
  assert.equal((await getConversations(owner.shop))[0].avatarUrl, photo)

  await pool.query(
    'INSERT INTO orders(shop_id, customer_id, payment_code, subtotal, total, shipping_name) VALUES ($1,$2,$3,1000,1000,$4)',
    [owner.shop, owner.customerId, randomUUID(), 'Tên trên đơn'],
  )
  try {
    assert.equal((await getConversations(owner.shop))[0].customerName, 'Tên trên đơn')
    await customers.update(owner.shop, owner.customerId, { name: 'Tên chủ cửa hàng lưu' })
    assert.deepEqual((await conversations.listRecipients(owner.shop))[0], {
      id: owner.id, name: 'Tên chủ cửa hàng lưu', avatarUrl: photo, avatarVersion: row.avatarVersion,
    })
    await pool.query('UPDATE shops SET fb_page_id = $2 WHERE id = $1', [owner.shop, randomUUID()])
    assert.equal((await getConversations(owner.shop))[0].avatarUrl, null)
    assert.equal(await refresh(owner.shop, owner.id), false)
    assert.equal(fetch.mock.callCount(), 1)
  } finally {
    await pool.query('DELETE FROM orders WHERE shop_id = $1', [owner.shop])
  }
})

test('permission errors and retries are bounded, and broken images can refresh once early', async (t) => {
  if (!await dbAvailable()) return t.skip('PostgreSQL not available')
  const owner = await contact(t)
  let response = () => Response.json({ error: { code: 10 } }, { status: 403 })
  const fetch = meta(t, owner, () => response())
  const refresh = () => refreshCustomerProfile(owner.shop, owner.id)
  assert.equal(await refresh(), false)
  assert.equal(await refresh(), false)
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal((await getConversations(owner.shop))[0].customerName, 'Khách hàng')
  await pool.query("UPDATE customers SET messenger_profile_attempted_at = now() - interval '25 hours' WHERE id = $1", [owner.customerId])
  response = () => Response.json(profile)
  assert.equal(await refresh(), true)
  const [first] = await getConversations(owner.shop)
  response = () => Response.json({ ...profile, profile_pic: nextPhoto })
  const report = (row) => reportProfileImageError(owner.shop, owner.id, row.avatarVersion.toISOString())
  await report(first)
  const deadline = Date.now() + 2000
  let current
  do {
    await setTimeout(20)
    ;[current] = await getConversations(owner.shop)
  } while (current.avatarUrl !== nextPhoto && Date.now() < deadline)
  assert.equal(current.avatarUrl, nextPhoto)
  await report(first)
  assert.equal((await getConversations(owner.shop))[0].avatarUrl, nextPhoto)
  await report(current)
  await setTimeout(75)
  assert.equal((await getConversations(owner.shop))[0].avatarUrl, null)
  assert.equal(fetch.mock.callCount(), 3)
  await pool.query("UPDATE customers SET messenger_profile_attempted_at = now() - interval '25 hours' WHERE id = $1", [owner.customerId])
  response = () => Response.json({ ...profile, profile_pic: 'https://test.fbcdn.net/example.png?access_token=forbidden' })
  assert.equal(await refresh(), true)
  assert.equal((await getConversations(owner.shop))[0].avatarUrl, null)
})
