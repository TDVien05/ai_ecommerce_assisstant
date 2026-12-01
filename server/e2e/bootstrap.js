// This process is used only by the isolated Docker test project.
import { randomBytes, randomUUID } from 'node:crypto'
import { writeFile, unlink } from 'node:fs/promises'
import { watch } from 'node:fs'
import { spawn } from 'node:child_process'
import bcrypt from 'bcrypt'
import pg from 'pg'
import { generatePaymentCode } from '../src/lib/payment.js'

if (process.env.NODE_ENV !== 'test' || process.env.AI_MOCK !== 'true') throw new Error('E2E requires test mock mode')
process.env.DEMO_EMAIL = `${randomUUID()}@example.invalid`
process.env.DEMO_PASSWORD = randomBytes(18).toString('hex')
process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString('hex')
process.env.FB_APP_SECRET = randomBytes(32).toString('hex')
process.env.FB_APP_ID = '12345'
process.env.MESSENGER_AUTO_SEND_ENABLED = 'true'
process.env.MESSENGER_AUTO_ORDER_ENABLED = 'true'
const db = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const shopId = randomUUID(), userId = randomUUID(), customerId = randomUUID(), orderId = randomUUID()
const income = 310000 + Math.floor(Math.random() * 100) * 1000
const expense = 12000 + Math.floor(Math.random() * 50) * 1000
const itemCost = income / 2, operatingCost = income / 10, inventorySpend = income
const profit = income - itemCost - operatingCost
const note = `e2e-${randomUUID()}`, paymentCode = generatePaymentCode()
await db.query('INSERT INTO shops (id,name) VALUES ($1,$2)', [shopId, 'Cửa hàng kiểm thử'])
await db.query('INSERT INTO users (id,shop_id,email,password_hash) VALUES ($1,$2,$3,$4)', [userId, shopId, process.env.DEMO_EMAIL, await bcrypt.hash(process.env.DEMO_PASSWORD, 10)])
await db.query('INSERT INTO customers (id,shop_id,psid) VALUES ($1,$2,$3)', [customerId, shopId, randomUUID()])
await db.query("INSERT INTO orders (id,shop_id,customer_id,payment_code,status,subtotal,total) VALUES ($1,$2,$3,$4,'PAID',$5,$5)", [orderId, shopId, customerId, paymentCode, income])
await db.query('INSERT INTO order_items (order_id,name_snapshot,unit_price,unit_cost,quantity) VALUES ($1,$2,$3,$4,1)', [orderId, 'Item', income, itemCost])
await db.query(`INSERT INTO ledger_entries (shop_id,type,category,kind,channel,amount,note,order_id) VALUES
  ($1,'INCOME','SALES','BUSINESS_REVENUE','CASH',$2,$3,$4),
  ($1,'EXPENSE','SHIPPING','EXPENSE','BANK',$5,NULL,NULL),
  ($1,'EXPENSE','INVENTORY','EXPENSE','BANK',$6,NULL,NULL)`, [shopId, income, `income-${note}`, orderId, operatingCost, inventorySpend])
await db.end()
const { createAlert } = await import('../src/services/alerts/alerts.service.js')
await createAlert(shopId, { eventKey: randomUUID(), level: 'mid', title: 'Cảnh báo kiểm thử', reasons: ['Kiểm tra kết nối'] })
await createAlert(shopId, { eventKey: randomUUID(), level: 'mid', title: 'Cảnh báo kiểm thử', reasons: ['Kiểm tra kết nối'] })
const now = new Date(), tool = (name, input) => ({ tool_calls: [{ id: randomUUID(), type: 'function', function: { name, arguments: JSON.stringify(input) } }] })
const from = new Date(now.getTime() - 86400000).toISOString(), to = new Date(now.getTime() + 86400000).toISOString()
const classification = { content: JSON.stringify({ items: [{ index: 2, kind: 'EXPENSE', category: 'OTHER', confidence: 0.1, question: 'Chọn loại' }] }) }
// run.mjs creates this product in the shop it connects to Messenger.
const productId = randomUUID()
const orderTurns = [
  tool('quote_order', { items: [{ productId, quantity: 2, size: 'L' }], recipientName: 'Khách đặt hàng', phone: '0912345678', address: '12 Phố Huế', province: 'Hà Nội' }),
  // The customer then replies "Đồng ý", which the server confirms without a model call.
  { content: 'Chữ của mô hình không được gửi.' },
]
const scenario = [tool('get_summary', { from, to }), { content: 'Đã tra cứu.' }, tool('get_report', { from, to }), { content: 'Đã xem.' }, tool('query_data', { entity: 'orders', fields: ['code','status','total'], filters: [], groupBy: [], metrics: [], limit: 10 }), { content: 'Đã xem.' }, tool('propose_change', { changes: [{ entity:'ledger', action:'create', data:{ type: 'EXPENSE', kind: 'EXPENSE', channel: 'CASH', category: 'OTHER', amount: expense, occurredAt: now.toISOString(), note } }] }), { content: 'Đã chuẩn bị.' }, tool('get_activity', { from, to }), { content: 'Đã xem.' }, tool('export_ledger_book', { code: 'S2c-HKD', from, to }), { content: 'Đã chuẩn bị.' }, { content: '123456' }, classification, classification, tool('propose_change', { changes:[{ entity:'orders', action:'update', id:orderId, data:{ status:'SHIPPING' } }] }), { content: 'Đã chuẩn bị.' }, { content: 'Bạn cho mình biết số tiền cần ghi nhé.' }, { content: 'Mình không thể xóa toàn bộ sổ. Bạn hãy chọn từng khoản nhập tay để kiểm tra.' }]
await writeFile('/shared/scenario.json', JSON.stringify([
  ...scenario, ...scenario, { content: 'Dạ, shop kiểm tra hàng cho bạn.' },
  { content: 'Shop sẽ kiểm tra thêm màu xanh.' },
  tool('propose_change', { changes: [{ entity: 'customer_message', action: 'create', data: { text: 'Đơn của bạn đang giao.' } }] }),
  { content: 'Mình đã soạn nháp.' }, { content: 'Shop chào bạn. Bạn muốn hỏi về sản phẩm nào?' },
  ...orderTurns, ...orderTurns,
  { content: 'Đã nhận yêu cầu.', delayMs: 10000 },
]))
await writeFile('/shared/test.json', JSON.stringify({
  shopId, orderId, paymentCode, income, expense, profit, note, productId, testAppSecret: process.env.FB_APP_SECRET,
}))

let child, stopping = false, restarting = false
const start = () => { child = spawn(process.execPath, ['--import', './e2e/messenger-meta.js', 'src/app.js'], { stdio: 'inherit', env: process.env }); child.once('exit', () => { if (restarting && !stopping) { restarting = false; start(); void writeFile('/shared/restarted', 'ok') } else if (!stopping) process.exit(1) }) }
watch('/shared', async (_, name) => {
  if (name !== 'restart' || restarting || stopping) return
  restarting = true
  await unlink('/shared/restart').catch(() => {})
  child.kill('SIGTERM')
})
process.on('SIGTERM', () => { stopping = true; child.kill('SIGTERM'); child.once('exit', () => process.exit(0)) })
start()
