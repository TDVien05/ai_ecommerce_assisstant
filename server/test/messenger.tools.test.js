// Công cụ Messenger cho phép đọc và chuyển hội thoại cho chủ shop.
process.env.NODE_ENV = 'test'
process.env.LOG_LEVEL = 'fatal'
process.env.JWT_SECRET = 'test-secret-only'

import { test, after } from 'node:test'
import assert from 'node:assert/strict'

const { createShop, dropShops, dbAvailable, pool } = await import('../test-support/db.js')
const tools = await import('../src/services/messenger/tools/bot.tools.js')
const customerRepo = await import('../src/repositories/messenger/customer.repository.js')
const conversationRepo = await import('../src/repositories/messenger/conversation.repository.js')
const { createOrder } = await import('../src/services/orders/order.service.js')

after(async () => { await pool.end() })

const { searchProducts, getCustomerProfile, checkPaymentStatus, handoverToHuman } = tools

async function makeShop(extra = {}) {
  return createShop(`tool-${Date.now()}-${Math.random()}`, {
    bank_code: 'MB',
    bank_account_number: `40${String(Date.now()).slice(-7)}${Math.floor(Math.random() * 10)}`,
    bank_account_name: 'SHOP TEST',
    ...extra,
  })
}

async function makeProduct(shopId, overrides = {}) {
  const { rows } = await pool.query(
    `INSERT INTO products (shop_id, sku, name, price, cost, stock, is_active, tags, season, category)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, name, price, stock`,
    [shopId, overrides.sku ?? `SKU-${Math.random()}`, overrides.name ?? 'Áo thun trắng',
      overrides.price ?? 150000, overrides.cost ?? 80000, overrides.stock ?? 10, overrides.isActive ?? true,
      overrides.tags ?? [], overrides.season ?? null, overrides.category ?? null],
  )
  return rows[0]
}

async function makeCustomer(shopId, psid, profile = {}) {
  return customerRepo.upsertByPsid(shopId, { psid, ...profile })
}

const ctxFor = (shopId, psid, conversationId = null) => ({ shopId, psid, conversationId })

// ---------------------------------------------------------------- search_products

test('search_products: chỉ trả sản phẩm còn bán của đúng shop', async (t) => {
  if (!(await dbAvailable())) return t.skip('PostgreSQL không truy cập được')
  const shop = await makeShop()
  const other = await makeShop()
  try {
    await makeProduct(shop.id, { name: 'Áo thun trắng size M', price: 150000, stock: 5 })
    await makeProduct(shop.id, { name: 'Áo thun đen', price: 170000, stock: 3 })
    await makeProduct(other.id, { name: 'Áo thun shop khác', price: 999999 }) // must not leak

    const result = await searchProducts.run({ query: 'áo thun', limit: 5 }, ctxFor(shop.id, 'psid-x'))

    assert.equal(result.items.length, 2)
    const names = result.items.map((item) => item.name).sort()
    assert.deepEqual(names, ['Áo thun trắng size M', 'Áo thun đen'])
    assert.ok(result.items.every((item) => item.priceText.includes('₫')))
  } finally {
    await dropShops(shop.id, other.id)
  }
})

test('search_products: không khớp gì thì nói rõ, không bịa', async (t) => {
  if (!(await dbAvailable())) return t.skip('PostgreSQL không truy cập được')
  const shop = await makeShop()
  try {
    const result = await searchProducts.run({ query: 'tủ lạnh', limit: 5 }, ctxFor(shop.id, 'psid-x'))
    assert.deepEqual(result.items, [])
    assert.match(result.note, /không có sản phẩm/i)
  } finally {
    await dropShops(shop.id)
  }
})

test('search_products: sản phẩm đã ngừng bán không xuất hiện', async (t) => {
  if (!(await dbAvailable())) return t.skip('PostgreSQL không truy cập được')
  const shop = await makeShop()
  try {
    await makeProduct(shop.id, { name: 'Hàng cũ', isActive: false })
    const result = await searchProducts.run({ query: 'Hàng', limit: 5 }, ctxFor(shop.id, 'psid-x'))
    assert.deepEqual(result.items, [])
  } finally {
    await dropShops(shop.id)
  }
})

test('search_products: lọc theo mùa, danh mục, thẻ và giá; bỏ dấu tiếng Việt', async (t) => {
  if (!(await dbAvailable())) return t.skip('PostgreSQL không truy cập được')
  const shop = await makeShop()
  const other = await makeShop()
  try {
    await makeProduct(shop.id, { name: 'Áo len cổ lọ', price: 260000, season: 'dong', category: 'Áo', tags: ['áo len', 'mùa đông', 'giữ ấm'] })
    await makeProduct(shop.id, { name: 'Áo khoác bomber', price: 520000, season: 'dong', category: 'Áo', tags: ['áo khoác', 'mùa đông'] })
    await makeProduct(shop.id, { name: 'Áo thun trắng', price: 150000, season: 'bon_mua', category: 'Áo', tags: ['áo thun'] })
    await makeProduct(shop.id, { name: 'Quần jean', price: 420000, season: 'bon_mua', category: 'Quần', tags: ['quần jean'] })
    await makeProduct(other.id, { name: 'Áo len shop khác', price: 999999, season: 'dong', category: 'Áo', tags: ['mùa đông'] })

    const ctx = ctxFor(shop.id, 'psid-x')
    const winter = await searchProducts.run({ season: 'dong', limit: 10 }, ctx)
    assert.deepEqual(winter.items.map((item) => item.name).sort(), ['Áo khoác bomber', 'Áo len cổ lọ'])
    assert.ok(winter.items.every((item) => item.season === 'dong'))

    // "mua dong" matches the tag, not the product name.
    const byTagPhrase = await searchProducts.run({ query: 'mua dong', limit: 10 }, ctx)
    assert.deepEqual(byTagPhrase.items.map((item) => item.name).sort(), ['Áo khoác bomber', 'Áo len cổ lọ'])

    // Accent-free keyword matches the name.
    const byKeyword = await searchProducts.run({ query: 'ao khoac', limit: 10 }, ctx)
    assert.deepEqual(byKeyword.items.map((item) => item.name), ['Áo khoác bomber'])

    const byTags = await searchProducts.run({ tags: ['giu am'], limit: 10 }, ctx)
    assert.deepEqual(byTags.items.map((item) => item.name), ['Áo len cổ lọ'])

    const byCategory = await searchProducts.run({ category: 'quần', limit: 10 }, ctx)
    assert.deepEqual(byCategory.items.map((item) => item.name), ['Quần jean'])

    const byPrice = await searchProducts.run({ season: 'dong', maxPrice: 300000, limit: 10 }, ctx)
    assert.deepEqual(byPrice.items.map((item) => item.name), ['Áo len cổ lọ'])

    const browse = await tools.browseProducts.run({}, ctx)
    assert.equal(browse.items.length, 4, 'chỉ sản phẩm của shop này')
    assert.ok(browse.items.every((item) => !('variants' in item)), 'bản duyệt danh mục phải gọn')
  } finally {
    await dropShops(shop.id, other.id)
  }
})

test('browse_products: mặc định ẩn hàng hết tồn kho', async (t) => {
  if (!(await dbAvailable())) return t.skip('PostgreSQL không truy cập được')
  const shop = await makeShop()
  try {
    await makeProduct(shop.id, { name: 'Còn hàng', stock: 3 })
    await makeProduct(shop.id, { name: 'Hết hàng', stock: 0 })
    const result = await tools.browseProducts.run({}, ctxFor(shop.id, 'psid-x'))
    assert.deepEqual(result.items.map((item) => item.name), ['Còn hàng'])
  } finally {
    await dropShops(shop.id)
  }
})

// ---------------------------------------------------------------- get_customer_profile

test('get_customer_profile: đọc đúng khách theo psid, không lẫn khách khác', async (t) => {
  if (!(await dbAvailable())) return t.skip('PostgreSQL không truy cập được')
  const shop = await makeShop()
  try {
    await makeCustomer(shop.id, 'psid-a', { name: 'Nguyễn Thu Hà', phone: '0901234567', address: '1 Lê Lợi' })
    await makeCustomer(shop.id, 'psid-b', { name: 'Trần Minh Anh' })

    const a = await getCustomerProfile.run({}, ctxFor(shop.id, 'psid-a'))
    assert.deepEqual(a, { name: 'Nguyễn Thu Hà', phone: '0901234567', address: '1 Lê Lợi' })

    const b = await getCustomerProfile.run({}, ctxFor(shop.id, 'psid-b'))
    assert.equal(b.name, 'Trần Minh Anh')
    assert.equal(b.phone, null)
  } finally {
    await dropShops(shop.id)
  }
})

// ---------------------------------------------------------------- check_payment_status

async function makeOrder(shopId, psid) {
  const product = await makeProduct(shopId)
  const customer = await makeCustomer(shopId, psid)
  return createOrder(shopId, {
    customerId: customer.id, subtotal: 150000, shippingFee: 0, total: 150000,
    shippingName: 'Khách thử', shippingPhone: '0901234567', shippingAddress: 'Địa chỉ thử',
  }, [{ productId: product.id, nameSnapshot: product.name, quantity: 1, unitCost: 80000, unitPrice: 150000 }])
}

test('check_payment_status: trả trạng thái thật, nhắc chưa được xác nhận', async (t) => {
  if (!(await dbAvailable())) return t.skip('PostgreSQL không truy cập được')
  const shop = await makeShop()
  const psid = `psid-${Date.now()}`
  try {
    const created = await makeOrder(shop.id, psid)

    const result = await checkPaymentStatus.run({ paymentCode: created.payment_code }, ctxFor(shop.id, psid))
    assert.equal(result.status, 'AWAITING_PAYMENT')
    assert.match(result.note, /chờ ngân hàng xác nhận/)

    // Mark it paid the way the webhook would, then the tool must report PAID.
    await pool.query("UPDATE orders SET status = 'PAID', paid_at = now() WHERE id = $1", [created.id])
    const paid = await checkPaymentStatus.run({ paymentCode: created.payment_code }, ctxFor(shop.id, psid))
    assert.equal(paid.status, 'PAID')
    assert.match(paid.note, /ngân hàng xác nhận thanh toán/)
  } finally {
    await dropShops(shop.id)
  }
})

test('check_payment_status: mã sai thì không lộ đơn, không bịa trạng thái', async (t) => {
  if (!(await dbAvailable())) return t.skip('PostgreSQL không truy cập được')
  const shop = await makeShop()
  try {
    const result = await checkPaymentStatus.run({ paymentCode: 'DHKHONGCO' }, ctxFor(shop.id, 'psid-x'))
    assert.equal(result.status, null)
    assert.match(result.note, /Không tìm thấy đơn/)
  } finally {
    await dropShops(shop.id)
  }
})

test('check_payment_status: mã của shop khác không đọc được', async (t) => {
  if (!(await dbAvailable())) return t.skip('PostgreSQL không truy cập được')
  const shop = await makeShop()
  const other = await makeShop()
  const psid = `psid-${Date.now()}`
  try {
    const foreign = await makeOrder(other.id, psid)

    const result = await checkPaymentStatus.run({ paymentCode: foreign.payment_code }, ctxFor(shop.id, 'psid-x'))
    assert.equal(result.status, null, 'không được thấy đơn của shop khác')
  } finally {
    await dropShops(shop.id, other.id)
  }
})

test('check_payment_status: chặn mã của khách khác trong cùng shop', async (t) => {
  if (!(await dbAvailable())) return t.skip('PostgreSQL không truy cập được')
  const shop = await makeShop()
  try {
    const order = await makeOrder(shop.id, 'psid-order-owner')
    await makeCustomer(shop.id, 'psid-other')
    const result = await checkPaymentStatus.run(
      { paymentCode: order.payment_code }, ctxFor(shop.id, 'psid-other'),
    )
    assert.equal(result.status, null)
  } finally {
    await dropShops(shop.id)
  }
})

// ---------------------------------------------------------------- handover_to_human

test('handover_to_human: đặt ai_paused để bot thôi trả lời', async (t) => {
  if (!(await dbAvailable())) return t.skip('PostgreSQL không truy cập được')
  const shop = await makeShop()
  const psid = `psid-${Date.now()}`
  try {
    const customer = await makeCustomer(shop.id, psid)
    const conversation = await conversationRepo.ensureForCustomer(shop.id, customer.id)

    const result = await handoverToHuman.run({ reason: 'Khách đòi hoàn tiền' }, ctxFor(shop.id, psid, conversation.id))
    assert.equal(result.ok, true)

    const after = await conversationRepo.findByCustomer(shop.id, customer.id)
    assert.equal(after.ai_paused, true, 'bot phải dừng trả lời hội thoại này')
  } finally {
    await dropShops(shop.id)
  }
})

test('handover_to_human: reason quá ngắn bị schema từ chối', () => {
  const result = tools.handoverToHuman.schema.safeParse({ reason: 'x' })
  assert.equal(result.success, false)
})

// ---------------------------------------------------------------- tool set

test('bộ công cụ bot chỉ đọc và chuyển hội thoại', () => {
  assert.equal(tools.botTools.length, 6)
  const names = tools.botTools.map((tool) => tool.name)
  assert.deepEqual(names.sort(), [
    'browse_products', 'check_payment_status', 'get_customer_profile', 'get_product_info', 'handover_to_human', 'search_products',
  ])
  assert.ok(tools.botTools.every((tool) => tool.schema && typeof tool.run === 'function'))
})
