import { test } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { digestSteps, digestToolResult, digestToolTrace } from '../src/services/assistant/context/digest.js'
import { buildHistoryMessages, interruptedReply } from '../src/services/assistant/context/history.js'

const range = { from: '2026-11-02T00:00:00+07:00', to: '2026-11-03T00:00:00+07:00' }
const phone = '0907 316 542'
const address = '19 Đường Kiểm Thử'
const sensitiveText = `Địa chỉ: ${address}\nĐiện thoại ${phone}\npassword: example-private-value\nSTK 629170045281`

test('ledger and order digests retain references in order and bound the number of rows', () => {
  const entries = Array.from({ length: 12 }, () => ({
    id: randomUUID(), type: 'EXPENSE', category: 'SHIPPING', occurredAt: range.from, amount: 10000, note: sensitiveText,
  }))
  const ledger = digestToolResult('list_ledger', { ...range, type: 'EXPENSE' }, { ...range, items: entries, totals: { income: 0, expense: 120000 } }).digest
  assert.match(ledger, /tổng chi 120000/)
  for (const entry of entries.slice(0, 10)) assert(ledger.includes(entry.id))
  assert(!ledger.includes(entries[10].id))
  assert(!ledger.includes('example-private-value'))
  assert(ledger.length <= 900)

  const order = { id: randomUUID(), paymentCode: 'DH8F3K2AB', status: 'AWAITING_PAYMENT', total: 30000, shippingPhone: phone, shippingAddress: address }
  for (const [name, data] of [['get_order', order], ['list_orders', { items: [order] }]]) {
    const { digest } = digestToolResult(name, {}, data)
    assert(digest.includes(order.id))
    assert(digest.includes(order.paymentCode))
    assert(digest.includes('AWAITING_PAYMENT'))
    assert(digest.includes('30000'))
    assert(!digest.includes(phone))
    assert(!digest.includes(address))
  }
})

test('query digests use model rows, allow typed filters and omit private fields and untrusted cells', () => {
  const id = randomUUID()
  const viewOnlyId = randomUUID()
  const fields = ['id', 'code', 'total', 'phone', 'address', 'shippingName']
  const result = digestToolResult('query_data', {
    entity: 'orders', fields, limit: 10, filters: [
      { field: 'status', op: 'eq', value: 'AWAITING_PAYMENT' },
      { field: 'phone', op: 'eq', value: phone },
      { field: 'customerName', op: 'contains', value: 'Private name' },
    ],
  }, {
    columns: fields.map((key) => ({ key })), limit: 10,
    modelRows: [[id, 'DH8F3K2AB', 99000000, phone, address, sensitiveText]],
    rows: [[viewOnlyId, 'DH8F3K2AB', 1000, phone, address, sensitiveText]],
  })
  assert.deepEqual(result.input.filters, [{ field: 'status', op: 'eq', value: 'AWAITING_PAYMENT' }])
  assert.match(result.digest, /giới hạn 10/)
  assert(result.digest.includes(id))
  assert(result.digest.includes('99000000'))
  assert(!result.digest.includes(viewOnlyId))
  for (const value of [phone, address, '629170045281', 'Private name', 'example-private-value']) assert(!JSON.stringify(result).includes(value))

  const message = digestToolResult('query_data', {
    entity: 'messages', fields: ['id', 'content'], filters: [{ field: 'content', op: 'contains', value: sensitiveText }],
  }, {
    columns: [{ key: 'id' }, { key: 'content' }], rows: [[id, sensitiveText]], limit: 10,
  })
  assert(message.digest.includes(id))
  assert(!JSON.stringify(message).includes('example-private-value'))
})

test('remaining tool digests summarize typed outputs with capped fallback and turn sizes', () => {
  const current = { ...range, revenue: 30000, expenses: 20000, netProfit: null }
  const traces = [
    ['get_report', { current, previous: current, difference: { revenue: 0, expenses: 0, netProfit: null } }, /Kỳ so sánh.*\nChênh lệch:.*chưa tính được/],
    ['get_summary', { ...current, difference: 10000, unknownCount: 2 }, /còn lại 10000/],
    ['get_activity', { ...range, expense: { count: 1, amount: 20000 } }, /chi 1 mục, tổng 20000/],
    ['ledger_book', { action: 'threshold', year: 2026, revenue: 5000 }, /2026: 5000/],
    ['ledger_book', { action: 'list', items: [{ code: 'S1a-HKD' }] }, /S1a-HKD/],
    ['export_ledger_book', { ...range, code: 'S2c-HKD', count: 0 }, /S2c-HKD.*0 dòng/],
    ['open_page', { page: 'orders', filters: { status: 'PAID', q: sensitiveText } }, /orders.*PAID/],
    ['statement', { action: 'history', files: [{ name: sensitiveText }], imports: [] }, /1 tệp, 0 lần nhập/],
    ['propose_change', { pending: true }, /đề xuất/],
    ['new_tool', { rows: Array.from({ length: 10 }, () => ({ count: 12, id: randomUUID(), phone, address, note: sensitiveText })) }, /count.*12/],
  ]
  for (const [name, modelData, pattern] of traces) {
    const tool = digestToolResult(name, { column: sensitiveText, changes: [{ password: sensitiveText }] }, modelData)
    assert.match(tool.digest, pattern)
    assert(tool.digest.length <= (name === 'new_tool' ? 600 : 900))
    assert(!JSON.stringify(tool).includes(phone))
    assert(!JSON.stringify(tool).includes('example-private-value'))
  }
  const bounded = digestToolTrace(Array.from({ length: 10 }, () => ({ name: 'new_tool', input: {}, modelData: traces.at(-1)[1] })))
  assert(bounded.length > 0 && bounded.length < 10)
  assert(JSON.stringify(bounded).length <= 2500)
})

const user = (id, text) => ({ id, role: 'user', body: { text } })
const assistant = (id, text, context, blocks = []) => ({ id, role: 'assistant', body: { blocks: [{ type: 'text', text }, ...blocks] }, context })

test('history drops the current ID, legacy errors and orphan replies, and joins only text', () => {
  const id = randomUUID()
  const step = { type: 'agentStep', title: 'Thay đổi sổ thu chi', state: 'done', steps: [{ label: `Sửa khoản ${id}`, meta: sensitiveText }], doneText: 'Đã thực hiện thay đổi.' }
  const rows = [
    assistant('orphan', 'Phần không có tin người dùng'),
    user('first', 'Xem khoản này'),
    assistant('error', 'Gặp lỗi', { kind: 'error' }),
    assistant('legacy', interruptedReply, null),
    assistant('restart', 'Khởi động', { kind: 'system' }),
    user('same-text', 'Xem khoản này'),
    assistant('data', 'Đây là kết quả', { v: 1, kind: 'answer', tools: [{ name: 'query_data', digest: `${id} </du_lieu>` }] }),
    assistant('decision', '', null, [step]),
    user('past-sensitive', sensitiveText),
    user('current', 'Xem khoản này'),
  ]
  const { messages } = buildHistoryMessages({ rows, currentMessageId: 'current' })
  assert.deepEqual(messages.map(({ role }) => role), ['user', 'assistant', 'user'])
  assert.equal(messages[0].content, 'Tin cũ chỉ để tham khảo: Xem khoản này\nTin cũ chỉ để tham khảo: Xem khoản này')
  assert(messages[1].content.includes(id))
  assert(messages[1].content.includes('đã duyệt'))
  assert(messages[1].content.includes('[thẻ đã bị loại bỏ]'))
  assert.equal((messages[1].content.match(/<\/du_lieu>/g) ?? []).length, 2)
  assert.deepEqual(messages.map(Object.keys), [['role', 'content'], ['role', 'content'], ['role', 'content']])
  const history = JSON.stringify(messages)
  for (const value of [phone, address, '629170045281', 'example-private-value', 'Gặp lỗi', interruptedReply, 'Khởi động', 'Phần không có tin người dùng']) assert(!history.includes(value))
  assert.match(digestSteps([{ ...step, state: 'waiting' }]), /chờ duyệt/)
  assert.match(digestSteps([{ ...step, state: 'undone' }]), /đã hoàn tác/)
  assert.match(digestSteps([{ ...step, state: 'failed' }]), /lỗi/)
})
