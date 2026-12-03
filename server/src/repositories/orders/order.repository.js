// All queries for the `orders` table. See docs/ARCHITECTURE.md, section "Repositories".
import { query, withTransaction } from '../../config/database.js'
import { requireShopId } from '../guard.js'

const columns = `id, shop_id, customer_id, payment_code, status, risk_level, subtotal, shipping_fee, total,
  shipping_name, shipping_phone, shipping_address, expires_at, paid_at, created_at`

export const STATUSES = [
  'AWAITING_PAYMENT', 'PAID', 'EXPIRED', 'CANCELLED', 'SHIPPING', 'COMPLETED',
  'SHIPPED', 'LIKELY_DELIVERED', 'DELIVERED', 'FOLLOWED_UP', 'REFUNDED',
]

export async function list(shopId, { status, from, to, limit = 100, offset = 0 } = {}, db) {
  requireShopId(shopId)
  const params = [shopId]
  let where = 'shop_id = $1'
  if (status) {
    params.push(status)
    where += ` AND status = $${params.length}`
  }
  if (from) {
    params.push(from)
    where += ` AND created_at >= $${params.length}`
  }
  if (to) {
    params.push(to)
    where += ` AND created_at < $${params.length}`
  }
  params.push(limit, offset)
  const { rows } = await query(
    `SELECT ${columns} FROM orders WHERE ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params, db,
  )
  return rows
}

export async function findById(shopId, id, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT ${columns} FROM orders WHERE shop_id = $1 AND id = $2`,
    [shopId, id], db,
  )
  const order = rows[0]
  if (!order) return null
  const items = await query('SELECT * FROM order_items WHERE order_id = $1 ORDER BY name_snapshot', [id], db)
  return { ...order, items: items.rows }
}

/** The customer's most recent order that a payment message could be about: made in the last week. */
export async function findLatestForCustomer(shopId, customerId, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT ${columns} FROM orders WHERE shop_id = $1 AND customer_id = $2 AND status <> 'CANCELLED'
       AND created_at > now() - interval '7 days' ORDER BY created_at DESC, id DESC LIMIT 1`,
    [shopId, customerId], db,
  )
  return rows[0] ?? null
}

/** Mark an order the owner must look at. Payment status is left alone, so the bank can still confirm it. */
export async function setRiskLevel(shopId, id, riskLevel, db) {
  requireShopId(shopId)
  await query('UPDATE orders SET risk_level = $3 WHERE shop_id = $1 AND id = $2', [shopId, id, riskLevel], db)
}

/** Payment codes are globally unique; the shop id keeps the lookup tenant-scoped. */
export async function findByPaymentCode(shopId, paymentCode, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT ${columns} FROM orders WHERE shop_id = $1 AND payment_code = $2`,
    [shopId, paymentCode], db,
  )
  return rows[0] ?? null
}

/**
 * Cross-shop lookup for webhook intake only: SePay gives us a code but not the shop.
 * Returns the shop that owns the order, or null.
 */
export async function findShopByPaymentCode(paymentCode, db) {
  if (!paymentCode) return null
  const { rows } = await query(
    'SELECT shop_id, id, status, total FROM orders WHERE payment_code = $1',
    [paymentCode], db,
  )
  return rows[0] ?? null
}

/** Create the order and its items in one transaction: the caller's `db` when given. */
export async function create(shopId, order, items, db) {
  requireShopId(shopId)
  const insert = async (client) => {
    const { rows } = await query(
      `INSERT INTO orders (shop_id, customer_id, payment_code, status, risk_level, subtotal,
                           shipping_fee, total, shipping_name, shipping_phone, shipping_address, expires_at,
                           shipping_zone, shipping_fee_version)
       VALUES ($1, $2, $3, COALESCE($4, 'AWAITING_PAYMENT'), COALESCE($5, 'LOW'), $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING ${columns}`,
      [shopId, order.customerId, order.paymentCode, order.status ?? null, order.riskLevel ?? null,
        order.subtotal, order.shippingFee ?? 0, order.total, order.shippingName ?? null,
        order.shippingPhone ?? null, order.shippingAddress ?? null, order.expiresAt ?? null,
        order.shippingZone ?? null, order.shippingFeeVersion ?? null], client,
    )
    const created = rows[0]
    const stored = []
    for (const item of items) {
      const result = await query(
        `INSERT INTO order_items (order_id, product_id, name_snapshot, variant, unit_price, unit_cost, quantity)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [created.id, item.productId ?? null, item.nameSnapshot, item.variant ?? {}, item.unitPrice,
          item.unitCost ?? 0, item.quantity], client,
      )
      stored.push(result.rows[0])
    }
    return { ...created, items: stored }
  }
  return db ? insert(db) : withTransaction(insert)
}

export async function setStatus(shopId, id, status, { paidAt } = {}, db) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE orders SET status = $3,
            paid_at = COALESCE($4, paid_at)
      WHERE shop_id = $1 AND id = $2
      RETURNING ${columns}`,
    [shopId, id, status, paidAt ?? null], db,
  )
  return rows[0] ?? null
}

/** AWAITING_PAYMENT orders whose deadline has passed. */
export async function findExpired(shopId, now = new Date(), db) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT ${columns} FROM orders
      WHERE shop_id = $1 AND status = 'AWAITING_PAYMENT' AND expires_at IS NOT NULL AND expires_at < $2`,
    [shopId, now], db,
  )
  return rows
}

/**
 * Every expired AWAITING_PAYMENT order, across all shops. Used by the hourly/minute sweep,
 * which has no single tenant to scope to.
 */
export async function findAllExpired(now = new Date(), limit = 500, db) {
  const { rows } = await query(
    `SELECT ${columns} FROM orders
      WHERE status = 'AWAITING_PAYMENT' AND expires_at IS NOT NULL AND expires_at < $1
      ORDER BY expires_at LIMIT $2`,
    [now, limit], db,
  )
  return rows
}

/**
 * Compare-and-set: only expire an order that is still AWAITING_PAYMENT. Returns the row when it
 * flipped, null when something else moved it first (a payment arrived, the owner cancelled it).
 * That is what keeps a late webhook from being overwritten by the sweep.
 */
export async function expireIfAwaiting(shopId, id, client) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE orders SET status = 'EXPIRED'
      WHERE shop_id = $1 AND id = $2 AND status = 'AWAITING_PAYMENT'
      RETURNING ${columns}`,
    [shopId, id], client,
  )
  return rows[0] ?? null
}

/**
 * Compare-and-set: mark an order paid only while it is still AWAITING_PAYMENT, and stamp
 * `paid_at` at the same time. Returns null when another writer (a second webhook, the expiry
 * sweep) got there first, so the caller does not double-apply ledger and stock changes.
 */
export async function markPaidIfAwaiting(shopId, id, paidAt, client) {
  requireShopId(shopId)
  const { rows } = await query(
    `UPDATE orders SET status = 'PAID', risk_level = 'LOW', paid_at = COALESCE($3, now())
      WHERE shop_id = $1 AND id = $2 AND status = 'AWAITING_PAYMENT'
      RETURNING ${columns}`,
    [shopId, id, paidAt ?? null], client,
  )
  return rows[0] ?? null
}

/** Item lines with the product id, for a stock movement. */
export async function findItemsForStock(shopId, orderId, client) {
  requireShopId(shopId)
  const { rows } = await query(
    `SELECT i.product_id, i.quantity FROM order_items i
       JOIN orders o ON o.id = i.order_id
      WHERE o.shop_id = $1 AND o.id = $2 AND i.product_id IS NOT NULL`,
    [shopId, orderId], client,
  )
  return rows
}

const viewColumns = `o.id,o.payment_code,o.status,o.risk_level,o.subtotal,o.shipping_fee,o.total,o.paid_at,o.created_at,o.expires_at,o.shipping_phone,o.shipping_address,COALESCE(c.name,o.shipping_name,'Khách hàng') AS customer_name`

const viewFrom = `FROM orders o LEFT JOIN customers c ON c.id=o.customer_id AND c.shop_id=o.shop_id`

export async function listOrders(shopId, status, client, { from = null, to = null, overdue = false, code = null } = {}) {
  const { rows } = await query(`SELECT ${viewColumns} ${viewFrom}
    WHERE o.shop_id = $1 AND ($2::text IS NULL OR o.status = $2)
      AND ($3::timestamptz IS NULL OR o.created_at >= $3) AND ($4::timestamptz IS NULL OR o.created_at < $4)
      AND (NOT $5::boolean OR (o.status = 'AWAITING_PAYMENT' AND o.expires_at <= now()))
      AND ($6::text IS NULL OR o.payment_code = $6)
    ORDER BY o.created_at DESC, o.id LIMIT 100`, [shopId, status ?? null, from, to, overdue, code], client)
  return rows
}

export async function findOrder(shopId, code, client, lock = false) {
  const { rows } = await query(`SELECT ${viewColumns} ${viewFrom} WHERE o.shop_id=$1 AND o.payment_code=$2${lock ? ' FOR UPDATE OF o' : ''}`, [shopId,code], client)
  return rows[0] ?? null
}

export async function findViewById(shopId, id, client, lock = false) {
  const { rows } = await query(`SELECT ${viewColumns} ${viewFrom} WHERE o.shop_id=$1 AND o.id=$2${lock ? ' FOR UPDATE OF o' : ''}`, [shopId,id], client)
  return rows[0] ?? null
}

export async function setStatusFrom(shopId, id, oldStatus, status, client) {
  const { rows } = await query(`UPDATE orders SET status=$4 WHERE shop_id=$1 AND id=$2 AND status=$3 RETURNING id,payment_code,status,subtotal,shipping_fee,total,paid_at,created_at`, [shopId,id,oldStatus,status], client)
  return rows[0] ?? null
}

export async function exists(shopId,id,client) { const {rowCount}=await query('SELECT 1 FROM orders WHERE shop_id=$1 AND id=$2',[shopId,id], client);return rowCount>0 }

/** Demo copy: how far to shift template dates so its newest order lands "now" (Postgres interval text). */
export async function demoShift(templateId, db) {
  const { rows } = await query(
    `SELECT (now() - COALESCE(greatest(
       (SELECT max(greatest(created_at, paid_at)) FROM orders WHERE shop_id = $1),
       (SELECT max(occurred_at) FROM ledger_entries WHERE shop_id = $1),
       (SELECT max(transaction_date) FROM payment_transactions WHERE shop_id = $1)
    ), now()))::text AS shift`,
    [templateId], db,
  )
  return rows[0].shift
}

/** Demo copy: temp table demo_order_map (old_id -> new_id) for the child tables; dropped on commit. */
export async function createDemoOrderMap(templateId, db) {
  await query(`
    CREATE TEMP TABLE demo_order_map ON COMMIT DROP AS
    SELECT o.id AS old_id, gen_random_uuid() AS new_id
      FROM orders o WHERE o.shop_id = $1`, [templateId], db)
}

/** Demo copy: orders, using demo_order_map ids and the copied customers. Run after customers. */
export async function copyFromShop(shopId, templateId, interval, codeSuffix, db) {
  await query(
    `INSERT INTO orders (id, shop_id, customer_id, payment_code, status, risk_level, subtotal, shipping_fee,
                         total, shipping_name, shipping_phone, shipping_address, expires_at, paid_at, created_at)
     SELECT m.new_id, $1, nc.id, o.payment_code || '-' || $4, o.status, o.risk_level,
            o.subtotal, o.shipping_fee, o.total, o.shipping_name, o.shipping_phone, o.shipping_address,
            o.expires_at + $3::interval, o.paid_at + $3::interval, o.created_at + $3::interval
       FROM orders o
       JOIN demo_order_map m ON m.old_id = o.id
       JOIN customers tc ON tc.id = o.customer_id
       JOIN customers nc ON nc.shop_id = $1 AND nc.psid = tc.psid
      WHERE o.shop_id = $2`,
    [shopId, templateId, interval, codeSuffix], db,
  )
}

/** Activity in a period: count and total of orders per status. */
export async function activityByStatus(shopId, from, to, db) {
  const { rows } = await query(`SELECT status,count(*)::int AS count,coalesce(sum(total),0)::text AS amount
    FROM orders WHERE shop_id=$1 AND created_at >= $2 AND created_at < $3 GROUP BY status ORDER BY status`, [shopId, from, to], db)
  return rows
}
