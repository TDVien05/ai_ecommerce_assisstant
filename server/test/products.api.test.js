import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { insertOwners } from '../test-support/owners.js'

test('products API scopes shops and hides instead of deleting', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
  const { pool } = await import('../src/db/pool.js')
  const { env } = await import('../src/config/env.js')
  const { createApp } = await import('../src/app.js')
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const url = `http://127.0.0.1:${server.address().port}/api/products`
  const shop = randomUUID()
  const other = randomUUID()
  const headers = (shopId) => ({ Authorization: `Bearer ${jwt.sign({ shopId }, env.JWT_SECRET, { subject: shopId })}`, 'Content-Type': 'application/json' })
  const request = (path = '', method = 'GET', body, shopId = shop) => fetch(url + path, { method, headers: headers(shopId), ...(body ? { body: JSON.stringify(body) } : {}) })
  try {
    await pool.query('INSERT INTO shops (id,name) VALUES ($1,$2),($3,$4)', [shop, 'A', other, 'B'])
    await insertOwners(pool, [shop, other])

    assert.equal((await fetch(url)).status, 401)

    const createdResponse = await request('', 'POST', { name: 'Áo thun', sku: 'AT-01', price: 150000, cost: 90000, stock: 10 })
    assert.equal(createdResponse.status, 201)
    const { item } = await createdResponse.json()
    assert.equal(item.name, 'Áo thun')
    assert.equal(item.price, 150000)
    assert.equal(item.isActive, true)

    const listA = await (await request()).json()
    assert.equal(listA.items.length, 1)
    assert.deepEqual({ page: listA.page, limit: listA.limit, total: listA.total }, { page: 1, limit: 50, total: 1 })
    assert.equal((await (await request('', 'GET', undefined, other)).json()).items.length, 0)

    // Another shop sees the same id as missing for read, update and hide.
    assert.equal((await request(`/${item.id}`, 'GET', undefined, other)).status, 404)
    assert.equal((await request(`/${item.id}`, 'PATCH', { price: 1 }, other)).status, 404)
    assert.equal((await request(`/${item.id}`, 'DELETE', undefined, other)).status, 404)

    assert.equal((await request('', 'POST', { price: 100 })).status, 400)
    assert.equal((await request('', 'POST', { name: 'X', price: -1 })).status, 400)
    assert.equal((await request('', 'POST', { name: 'X', price: 1, image_url: 'not-a-url' })).status, 400)
    assert.equal((await request(`/${item.id}`, 'PATCH', {})).status, 400)
    assert.equal((await request(`?q=${'a'.repeat(101)}`)).status, 400)
    assert.equal((await request('/not-a-uuid')).status, 400)

    const hidden = await request(`/${item.id}`, 'DELETE')
    assert.equal(hidden.status, 200)
    assert.equal((await hidden.json()).item.isActive, false)
    assert.equal((await (await request()).json()).items.length, 0)
    assert.equal((await (await request('?includeInactive=1')).json()).items.length, 1)
    assert.equal((await request(`/${item.id}`, 'DELETE')).status, 200)

    const reactivated = await request(`/${item.id}`, 'PATCH', { is_active: true })
    assert.equal(reactivated.status, 200)
    assert.equal((await reactivated.json()).item.isActive, true)
    assert.equal((await (await request()).json()).items.length, 1)

    for (const name of ['B', 'C', 'D']) await request('', 'POST', { name, price: 1000 })
    const firstPage = await (await request('?limit=2&page=1')).json()
    const secondPage = await (await request('?limit=2&page=2')).json()
    assert.equal(firstPage.items.length, 2)
    assert.equal(secondPage.items.length, 2)
    assert.equal(firstPage.total, 4)
    assert.equal(secondPage.total, 4)
    assert.equal(secondPage.page, 2)
    assert.notEqual(firstPage.items[0].id, secondPage.items[0].id)
  } finally {
    await pool.query('DELETE FROM products WHERE shop_id = ANY($1::uuid[])', [[shop, other]])
    await pool.query('DELETE FROM shops WHERE id = ANY($1::uuid[])', [[shop, other]])
    await new Promise((resolve) => server.close(resolve))
    await pool.end()
  }
})
