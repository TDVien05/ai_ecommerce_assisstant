import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'

test('resource changes preserve dependent records and reject stale order prices', {
  skip: !process.env.TEST_DATABASE_URL,
  timeout: 20_000,
}, async () => {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL
  process.env.AI_MOCK = 'true'
  process.env.PROACTIVE_ENABLED = 'false'
  const { pool, withTransaction } = await import('../src/db/pool.js')
  const { makeStep } = await import('../src/services/assistant/steps.js')
  const { extractPaymentCode } = await import('../src/lib/payment.js')
  const { proposeChange } = await import('../src/services/assistant/tools/change.js')
  const { resourceChange } = await import('../src/services/assistant/tools/change-resources.js')
  const { insertMessage, createStep } = await import('../src/services/assistant/store.js')
  const { approve, undo } = await import('../src/services/assistant/approval.js')
  const auth = { shopId: randomUUID(), userId: randomUUID() }
  const other = { shopId: randomUUID(), userId: randomUUID() }
  const propose = (ctx, change) => proposeChange.propose(proposeChange.schema.parse({ changes: [change] }), ctx)
  const save = async (change) => {
    const actions = await propose(auth, change)
    const view = makeStep(actions)
    const message = { id: randomUUID(), role: 'assistant', blocks: [view] }
    await withTransaction(async (client) => {
      await insertMessage(auth.shopId, 'hub', message, client)
      await createStep(auth.shopId, 'hub', message.id, { view, actions }, client)
    })
    return { id: actions[0].input.id, stepId: view.stepId }
  }
  const pick = async (sql, id) => (await pool.query(sql, [id, auth.shopId])).rows[0]
  try {
    for (const { shopId, userId } of [auth, other]) {
      await pool.query('INSERT INTO shops (id,name) VALUES ($1,$2)', [shopId, 'Resource fixture'])
      await pool.query("INSERT INTO users (id,shop_id,email,password_hash) VALUES ($1,$2,$3,'test')", [userId, shopId, `${userId}@example.invalid`])
    }

    const product = await save({ entity: 'products', action: 'create', data: { name: 'Item', price: 120, cost: 80, stock: 8, tags: ['mùa đông', 'giữ ấm'], season: 'dong', category: 'Áo' } })
    const customer = await save({ entity: 'customers', action: 'create', data: { name: 'Customer' } })
    const todo = await save({ entity: 'todos', action: 'create', data: { title: 'Check' } })
    const getProduct = (id) => pick('SELECT price, stock, is_active, tags, season, category FROM products WHERE id = $1 AND shop_id = $2', id)
    assert.equal(await getProduct(product.id), undefined)
    for (const step of [product, customer, todo]) {
      await assert.rejects(approve(other, step.stepId), { code: 'STEP_NOT_FOUND' })
      await approve(auth, step.stepId)
    }
    assert.deepEqual(await getProduct(product.id), { price: 120, stock: 8, is_active: true, tags: ['mùa đông', 'giữ ấm'], season: 'dong', category: 'Áo' })

    const restyle = await save({ entity: 'products', action: 'update', id: product.id, data: { season: 'ha', category: 'Áo sơ mi', tags: ['mùa hè'], stock: 12 } })
    await approve(auth, restyle.stepId)
    assert.deepEqual(await getProduct(product.id), { price: 120, stock: 12, is_active: true, tags: ['mùa hè'], season: 'ha', category: 'Áo sơ mi' })
    await undo(auth, restyle.stepId)
    assert.deepEqual(await getProduct(product.id), { price: 120, stock: 8, is_active: true, tags: ['mùa đông', 'giữ ấm'], season: 'dong', category: 'Áo' })

    const deactivate = { entity: 'products', action: 'delete', id: product.id }
    const described = resourceChange.describe({ input: deactivate, expected: { name: 'Item', sku: 'SKU-X' } })
    assert.match(described.steps[0].label, /Ngừng bán — Item/)
    assert.match(described.steps[0].meta, /Mã hàng: SKU-X/)
    await assert.rejects(propose(other, deactivate), { code: 'NOT_FOUND' })
    const deactivation = await save(deactivate)
    await approve(auth, deactivation.stepId)
    assert.equal((await getProduct(product.id)).is_active, false)
    await undo(auth, deactivation.stepId)
    assert.equal((await getProduct(product.id)).is_active, true)

    const createOrder = { entity: 'orders', action: 'create', data: { customerId: customer.id, items: [{ productId: product.id, quantity: 2 }], shippingFee: 10 } }
    await assert.rejects(propose(other, createOrder), { code: 'ORDER_NOT_FOUND' })
    const oldQuote = await save(createOrder)
    await pool.query('UPDATE products SET price = 150 WHERE id = $1 AND shop_id = $2', [product.id, auth.shopId])
    await assert.rejects(approve(auth, oldQuote.stepId), { code: 'STEP_CONFLICT' })
    const order = await save(createOrder)
    await approve(auth, order.stepId)
    const getOrder = () => pick('SELECT total,status FROM orders WHERE id = $1 AND shop_id = $2', order.id)
    assert.deepEqual(await getOrder(), { total: 310, status: 'AWAITING_PAYMENT' })
    // Mã phải đọc được từ nội dung chuyển khoản, và đơn phải có hạn trả 30 phút.
    const payable = await pick('SELECT payment_code, extract(epoch FROM expires_at - created_at)::float AS seconds FROM orders WHERE id = $1 AND shop_id = $2', order.id)
    assert.match(payable.payment_code, /^DH[2-9A-HJ-NP-Z]{8}$/)
    assert.equal(extractPaymentCode(`${payable.payment_code} chuyen tien`), payable.payment_code)
    assert.ok(Math.abs(payable.seconds - 1800) < 60, 'hạn trả khoảng 30 phút')
    assert.equal((await getProduct(product.id)).stock, 8)
    await pool.query('UPDATE products SET price = 120 WHERE id = $1 AND shop_id = $2', [product.id, auth.shopId])
    await assert.rejects(undo(auth, customer.stepId), { code: 'STEP_CONFLICT' })
    await assert.rejects(undo(auth, product.stepId), { code: 'STEP_CONFLICT' })
    assert.deepEqual(await getOrder(), { total: 310, status: 'AWAITING_PAYMENT' })

    const conversation = randomUUID()
    await pool.query('INSERT INTO conversations (id,shop_id,customer_id) VALUES ($1,$2,$3)', [conversation, auth.shopId, customer.id])
    const pause = { entity: 'conversations', action: 'update', id: conversation, data: { aiPaused: true } }
    await assert.rejects(propose(other, pause), { code: 'NOT_FOUND' })
    const pauseStep = await save(pause)
    await approve(auth, pauseStep.stepId)
    const readPaused = () => pick('SELECT ai_paused FROM conversations WHERE id = $1 AND shop_id = $2', conversation)
    assert.equal((await readPaused()).ai_paused, true)
    await undo(auth, pauseStep.stepId)
    assert.equal((await readPaused()).ai_paused, false)

    await undo(auth, order.stepId)
    assert.equal(await getOrder(), undefined)
    await assert.rejects(undo(auth, customer.stepId), { code: 'STEP_CONFLICT' })
    await undo(auth, product.stepId)
    assert.equal(await getProduct(product.id), undefined)
    const deleteTodo = { entity: 'todos', action: 'delete', id: todo.id }
    await assert.rejects(propose(other, deleteTodo), { code: 'NOT_FOUND' })
    const deletion = await save(deleteTodo)
    await approve(auth, deletion.stepId)
    assert.equal(await pick('SELECT id FROM todos WHERE id = $1 AND shop_id = $2', todo.id), undefined)
    await undo(auth, deletion.stepId)
    assert.equal((await pick('SELECT id FROM todos WHERE id = $1 AND shop_id = $2', todo.id)).id, todo.id)
  } finally {
    await pool.end()
  }
})
