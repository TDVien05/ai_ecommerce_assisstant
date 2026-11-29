import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'

test('report and book tools share scoped financial data and disclose missing inputs', {
  skip: !process.env.TEST_DATABASE_URL,
  timeout: 20_000,
}, async () => {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
  process.env.AI_MOCK = 'true'
  const { pool } = await import('../src/db/pool.js')
  const { reportTool } = await import('../src/services/assistant/tools/report.js')
  const { ledgerBook } = await import('../src/services/assistant/tools/books.js')
  const { pageTool } = await import('../src/services/assistant/tools/page.js')
  const { getBook } = await import('../src/services/finance/books.service.js')
  const shopId = randomUUID(), other = randomUUID(), customer = randomUUID(), order = randomUUID()
  const ctx = { shopId }
  const range = {
    from: '2026-11-01T00:00:00+07:00', to: '2026-12-01T00:00:00+07:00',
    compareFrom: '2026-10-01T00:00:00+07:00', compareTo: '2026-11-01T00:00:00+07:00',
  }
  try {
    await pool.query('INSERT INTO shops (id,name) VALUES ($1,$3),($2,$4)', [shopId, other, 'Main report', 'Other report'])
    await pool.query('INSERT INTO customers (id,shop_id,psid) VALUES ($1,$2,$3)', [customer, shopId, randomUUID()])
    await pool.query("INSERT INTO orders (id,shop_id,customer_id,payment_code,status,subtotal,total) VALUES ($1,$2,$3,$4,'PAID',200,200)", [order, shopId, customer, randomUUID()])
    await pool.query("INSERT INTO order_items (order_id,name_snapshot,unit_price,unit_cost,quantity) VALUES ($1,'Item',100,40,2)", [order])
    await pool.query(`INSERT INTO ledger_entries (shop_id,type,category,kind,channel,amount,order_id,occurred_at,industry) VALUES
      ($1,'INCOME','SALES','BUSINESS_REVENUE','CASH',200,$3,'2026-11-01T00:00:00+07:00','Retail'),
      ($1,'EXPENSE','SHIPPING','EXPENSE','BANK',30,NULL,'2026-11-10T00:00:00+07:00',NULL),
      ($1,'INCOME','OTHER','PERSONAL','CASH',10,NULL,'2026-11-12T00:00:00+07:00',NULL),
      ($1,'EXPENSE','OTHER','TRANSFER','BANK',15,NULL,'2026-11-13T00:00:00+07:00',NULL),
      ($1,'EXPENSE','OTHER','EXPENSE','CASH',20,NULL,'2026-10-30T00:00:00+07:00',NULL),
      ($2,'INCOME','SALES','BUSINESS_REVENUE','CASH',9999,NULL,'2026-11-15T00:00:00+07:00',NULL)`, [shopId, other, order])

    const { current, previous, difference } = await reportTool.run(range, ctx)
    assert.deepEqual([current.revenue, current.expenses, current.cost, current.netProfit, current.cashIn, current.cashOut], [200, 30, 80, 90, 210, 45])
    assert.deepEqual(current.points, [{ date: '2026-11-01', revenue: 200 }])
    assert.deepEqual(current.products.map(({ quantity, revenue }) => [quantity, revenue]), [[2, 200]])
    assert.deepEqual([previous.netProfit, difference.revenue, difference.expenses, difference.netProfit], [-20, 200, 10, 110])
    const empty = (await reportTool.run({ from: range.compareFrom, to: range.compareTo }, { shopId: other })).current
    assert.deepEqual([empty.totalCount, empty.netProfit], [0, null])
    await assert.rejects(reportTool.run({ from: range.to, to: range.from }, ctx), { code: 'BAD_REQUEST' })

    await pool.query('UPDATE order_items SET unit_cost = 0 WHERE order_id = $1', [order])
    const missingCost = (await reportTool.run(range, ctx)).current
    assert.deepEqual([missingCost.missingCostCount, missingCost.netProfit], [1, null])
    await pool.query('UPDATE order_items SET unit_cost = 40 WHERE order_id = $1', [order])
    const { rows: [unknown] } = await pool.query("INSERT INTO ledger_entries (shop_id,type,category,kind,amount,occurred_at) VALUES ($1,'INCOME','OTHER',NULL,700,'2026-11-14T00:00:00+07:00') RETURNING id", [shopId])
    const incomplete = (await reportTool.run(range, ctx)).current
    assert.deepEqual([incomplete.unknownCount, incomplete.netProfit, incomplete.revenue], [1, null, 200])
    await pool.query('DELETE FROM ledger_entries WHERE id = $1 AND shop_id = $2', [unknown.id, shopId])

    const selected = { from: range.from, to: range.to, code: 'S2a-HKD' }
    const book = await getBook(shopId, selected)
    assert.deepEqual(book.sections.map(({ title, totals }) => [title, totals.revenue]), [['Retail', 200]])
    assert.equal((await ledgerBook.run({ action: 'identity' }, ctx)).name, 'Main report')
    const columns = await ledgerBook.run({ action: 'columns', column: 'Ghi chú riêng', ...selected }, ctx)
    assert.match(columns.note, /chỉ lưu trong phiên/)
    assert.deepEqual((await pageTool.run({ page: 'ledger', filters: { code: selected.code } })).filters, { code: selected.code, tab: 'templates' })
    assert.equal(pageTool.schema.safeParse({ page: 'ledger', filters: { status: 'PAID' } }).success, false)
  } finally {
    await pool.end()
  }
})
