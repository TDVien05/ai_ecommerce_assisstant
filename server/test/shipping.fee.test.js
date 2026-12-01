import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PROVINCE_NAMES, findProvince, regionOf } from '../src/lib/shipping/provinces.js'
import { quoteShipping } from '../src/lib/shipping/fee.js'

test('đủ 34 tỉnh, thành phố, mỗi nơi thuộc đúng một miền', () => {
  assert.equal(PROVINCE_NAMES.length, 34)
  assert.equal(new Set(PROVINCE_NAMES).size, 34)
  const counts = { north: 0, central: 0, south: 0 }
  for (const name of PROVINCE_NAMES) {
    counts[regionOf(name)] += 1
    assert.equal(findProvince(name), name)
  }
  assert.deepEqual(counts, { north: 15, central: 11, south: 8 })
})

test('nhận cách viết khác của tên hiện tại, không đoán tên cũ hay tên mơ hồ', () => {
  for (const [input, expected] of [
    ['ha noi', 'Hà Nội'], ['Thành phố Hà Nội', 'Hà Nội'], ['tỉnh Thanh Hóa', 'Thanh Hóa'], ['TP Huế', 'Huế'],
    ['TP.HCM', 'TP. Hồ Chí Minh'], ['TPHCM', 'TP. Hồ Chí Minh'], ['Thành phố Hồ Chí Minh', 'TP. Hồ Chí Minh'],
    ['TP. Hồ Chí Minh', 'TP. Hồ Chí Minh'], ['  Đà   Nẵng ', 'Đà Nẵng'], ['Đà Nẵng'.normalize('NFD'), 'Đà Nẵng'],
  ]) assert.equal(findProvince(input), expected, input)
  for (const input of ['Bình Dương', 'Hà Giang', 'Thừa Thiên Huế', 'Sài Gòn', 'Hà', '12 Lê Lợi, Hà Nội', '', null, undefined]) {
    assert.equal(findProvince(input), null, String(input))
  }
})

test('mỗi vùng trả đúng phí và đổi chiều cho cùng kết quả', () => {
  for (const [from, to, quantity, zone, fee] of [
    ['TP. Hồ Chí Minh', 'TP. Hồ Chí Minh', 1, 'Z1', 22000],
    ['TP. Hồ Chí Minh', 'Cần Thơ', 2, 'Z2', 30000],
    ['TP. Hồ Chí Minh', 'Đà Nẵng', 3, 'Z3', 43000],
    ['Hà Nội', 'Đà Nẵng', 1, 'Z3', 38000],
    ['TP. Hồ Chí Minh', 'Hà Nội', 5, 'Z4', 63000],
    ['Hà Nội', 'TP. Hồ Chí Minh', 20, 'Z4', 153000],
  ]) {
    for (const [a, b] of [[from, to], [to, from]]) {
      const quote = quoteShipping({ from: a, to: b, quantity })
      assert.deepEqual([quote.ok, quote.zone, quote.fee, quote.version], [true, zone, fee, 'mock-v1'], `${a} → ${b}`)
    }
  }
})

test('phụ phí bắt đầu từ món thứ 3; quá 20 món hoặc thiếu nơi thì không báo phí', () => {
  const fee = (quantity) => quoteShipping({ from: 'Hà Nội', to: 'Hà Nội', quantity }).fee
  assert.deepEqual([fee(2), fee(3), fee(20)], [22000, 25000, 76000])
  const reason = (input) => quoteShipping({ from: 'Hà Nội', to: 'Huế', quantity: 1, ...input }).reason
  assert.equal(reason({ quantity: 21 }), 'too_many_items')
  for (const quantity of [0, -1, 1.5, '2']) assert.equal(reason({ quantity }), 'invalid_quantity', String(quantity))
  assert.equal(reason({ from: null }), 'unknown_origin')
  assert.equal(reason({ to: 'Bình Dương' }), 'unknown_destination')
})
