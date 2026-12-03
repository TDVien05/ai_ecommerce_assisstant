import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import jwt from 'jsonwebtoken'
import ExcelJS from 'exceljs'
import { insertOwners } from '../test-support/owners.js'

async function workbookBuffer(rows) {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Sản phẩm')
  for (const row of rows) sheet.addRow(row)
  return Buffer.from(await workbook.xlsx.writeBuffer())
}

test('products Excel import creates, updates by sku and rejects bad rows atomically', { skip: !process.env.TEST_DATABASE_URL }, async () => {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
  const { pool } = await import('../src/db/pool.js')
  const { env } = await import('../src/config/env.js')
  const { createApp } = await import('../src/app.js')
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  const base = `http://127.0.0.1:${server.address().port}/api/products`
  const shop = randomUUID()
  const other = randomUUID()
  const headers = (shopId) => ({ Authorization: `Bearer ${jwt.sign({ shopId }, env.JWT_SECRET, { subject: shopId })}` })
  const upload = (buffer, name = 'san-pham.xlsx', shopId = shop) => {
    const form = new FormData()
    form.append('file', new Blob([buffer]), name)
    return fetch(`${base}/import`, { method: 'POST', headers: headers(shopId), body: form })
  }
  const list = async (shopId = shop) => (await (await fetch(base, { headers: headers(shopId) })).json()).items
  try {
    await pool.query('INSERT INTO shops (id,name) VALUES ($1,$2),($3,$4)', [shop, 'A', other, 'B'])
    await insertOwners(pool, [shop, other])
    const header = ['Tên sản phẩm', 'Mã hàng', 'Mô tả', 'Giá bán', 'Giá vốn', 'Tồn kho', 'Danh mục', 'Mùa', 'Thẻ']

    assert.equal((await fetch(`${base}/import`, { method: 'POST' })).status, 401)

    const first = await upload(await workbookBuffer([
      header,
      ['Áo thun', 'AT-01', 'Cotton', '150.000', '90.000', 10, 'Áo', 'Đông', 'áo thun, giữ ấm'],
      ['Quần jean', 'QJ-01', '', 420000, '', 5, 'Quần', '', ''],
    ]))
    assert.equal(first.status, 200)
    assert.deepEqual(await first.json(), { created: 2, updated: 0 })
    const afterFirst = await list()
    assert.equal(afterFirst.length, 2)
    const winter = afterFirst.find((item) => item.sku === 'AT-01')
    assert.equal(winter.price, 150000)
    assert.equal(winter.season, 'dong')
    assert.equal(winter.category, 'Áo')
    assert.deepEqual(winter.tags, ['áo thun', 'giữ ấm'])

    const second = await upload(await workbookBuffer([
      header,
      ['Áo thun mới', 'AT-01', 'Cotton dày', 200000, 100000, 7],
      ['Mũ lưỡi trai', '', '', 120000, 0, 0],
    ]))
    assert.deepEqual(await second.json(), { created: 1, updated: 1 })
    const afterSecond = await list()
    assert.equal(afterSecond.length, 3)
    const updated = afterSecond.find((item) => item.sku === 'AT-01')
    assert.equal(updated.name, 'Áo thun mới')
    assert.equal(updated.price, 200000)
    assert.equal(updated.stock, 7)

    // Another shop importing the same sku gets its own row and never touches this shop's product.
    const otherImport = await upload(await workbookBuffer([header, ['Áo thun B', 'AT-01', '', 999000, 0, 1]]), 'san-pham.xlsx', other)
    assert.deepEqual(await otherImport.json(), { created: 1, updated: 0 })
    assert.equal((await list()).find((item) => item.sku === 'AT-01').price, 200000)

    assert.equal((await upload(await workbookBuffer([header, ['Sai giá', 'ERR-01', '', 'abc', 0, 0]]))).status, 400)
    assert.equal((await upload(await workbookBuffer([header, ['Sai mùa', 'ERR-02', '', 1000, 0, 0, 'Áo', 'Hè thu', '']]))).status, 400)
    assert.equal((await list()).length, 3)

    assert.equal((await upload(Buffer.from('not a zip'), 'hong.xlsx')).status, 400)
    assert.equal((await upload(await workbookBuffer([header, ['X', 'X-1', '', 1000, 0, 0]]), 'san-pham.csv')).status, 400)

    const template = await fetch(`${base}/import-template`, { headers: headers(shop) })
    assert.equal(template.status, 200)
    assert.match(template.headers.get('content-type'), /spreadsheetml/)
  } finally {
    await pool.query('DELETE FROM products WHERE shop_id = ANY($1::uuid[])', [[shop, other]])
    await pool.query('DELETE FROM shops WHERE id = ANY($1::uuid[])', [[shop, other]])
    await new Promise((resolve) => server.close(resolve))
    await pool.end()
  }
})
