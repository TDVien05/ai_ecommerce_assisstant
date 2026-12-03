import assert from 'node:assert/strict'
import { test } from 'node:test'
import { navNotices } from '../src/features/app/navNotices.ts'

test('không có việc chờ thì không hiện số', () => {
  assert.deepEqual(navNotices({}), { orders: undefined, fraud: undefined, messenger: undefined })
})

test('đếm việc chờ cho từng trang', () => {
  const result = navNotices({
    paidOrders: [{ status: 'PAID' }, { status: 'PAID' }],
    orders: [
      { id: 'a', status: 'AWAITING_PAYMENT', riskLevel: 'HIGH' }, { id: 'b', status: 'EXPIRED', riskLevel: 'MEDIUM' },
      { id: 'c', status: 'AWAITING_PAYMENT', riskLevel: 'LOW' }, { id: 'd', status: 'CANCELLED', riskLevel: 'HIGH' },
      { id: 'e', status: 'EXPIRED', riskLevel: 'HIGH' },
    ],
    alerts: [{ status: 'OPEN', orderId: 'a' }, { status: 'OPEN', orderId: 'b' }, { status: 'OPEN', orderId: 'c' }, { status: 'OPEN', orderId: 'd' }, { status: 'HELD', orderId: 'e' }],
    conversations: [{ pendingDrafts: 1 }, { pendingDrafts: 2, pendingOrders: 1 }, { careReports: 2 }],
  })
  assert.deepEqual([result.orders.count, result.orders.detail], [4, '2 đơn đã thanh toán chờ giao, 2 đơn cần kiểm tra chuyển khoản'])
  assert.deepEqual([result.fraud.count, result.fraud.tone], [4, 'alert'])
  assert.deepEqual([result.messenger.count, result.messenger.detail], [6, '3 bản nháp chờ duyệt, 1 đơn chờ xác nhận, 2 báo cáo chăm sóc chưa đọc'])
})

test('đơn nghi lừa đảo thôi được đếm khi cảnh báo đã được xử lý', () => {
  const orders = [{ id: 'a', status: 'EXPIRED', riskLevel: 'HIGH' }]
  for (const status of ['HELD', 'DISMISSED']) assert.equal(navNotices({ orders, alerts: [{ status, orderId: 'a' }] }).orders, undefined)
})
