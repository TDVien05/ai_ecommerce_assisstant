import assert from 'node:assert/strict'
import { test } from 'node:test'
import { looksLikeOrderMessage } from '../src/services/messenger/model-text.js'
import { provinceCandidates, suggestProvince } from '../src/lib/shipping/placeHints.js'
import { isPlainYes } from '../src/services/messenger/order-agreement.js'
import { askMissing, askOption, awaitingOrder, chooseProvince, confirmProvince, shortStock } from '../src/services/messenger/order-messages.js'

// Like a message from production that looked like a quote and was not the server's.
const fabricated = `Vâng, cảm ơn bạn. Shop đang gửi thông tin cho bạn.

Báo giá cho đơn mới:

- **Áo thun white tee (màu trắng, size M)** x 1
- Tổng tiền: 165.000 ₫
- Phí giao hàng: 45.000 ₫
- Tổng cộng: 210.000 ₫
- Người nhận: A, 0900000000
- Địa chỉ: Phường Long Bình, Thủ Đức

Bạn nhắn "Đồng ý" để đặt đơn nhé!`

test('nhận ra báo giá và tóm tắt đơn do mô hình tự viết', () => {
  for (const text of [
    fabricated, '- Phí giao hàng giả lập: 45.000 ₫\n- Tổng cộng: 210.000 ₫', 'Bạn nhắn “Đồng ý” để đặt đơn nhé!',
    'Bạn trả lời đồng ý là shop lên đơn.', 'Tổng cộng của bạn là 210.000 ₫ ạ.', 'Phí ship 30k nhé bạn.',
    'Người nhận: A\nĐịa chỉ: 12 Phố Huế', '[Shop đã gửi báo giá. Chi tiết nằm trong trạng thái đơn.]',
  ]) assert.equal(looksLikeOrderMessage(text), true, text)
})

test('tư vấn thường, câu hỏi của máy chủ và mẫu tổng đơn không bị coi là báo giá', () => {
  for (const text of [
    'Áo thun trắng size M giá 150.000 ₫, còn hàng ạ.', 'Shop có áo thun và quần jean. Bạn thích mẫu nào?',
    'Bạn cho shop xin địa chỉ và số điện thoại nhé.', 'Phí giao hàng sẽ được tính khi shop báo giá.',
    'Địa chỉ: shop bán online bạn nhé.', 'Tổng tiền đơn của bạn là 75.000 ₫.', 'Bạn có đồng ý nhận size L không?',
    askMissing(['name', 'province']), askOption('Áo', 'size', ['M']), shortStock('Áo', 2), confirmProvince('Hà Nội'), chooseProvince(['Cần Thơ', 'Đồng Nai']), awaitingOrder('DH2345ABCD'),
  ]) assert.equal(looksLikeOrderMessage(text), false, text)
})

test('địa danh chỉ gợi ý khi chỉ về đúng một tỉnh, thành phố hiện tại', () => {
  for (const [text, expected] of [
    ['Vinhome Grandpark, Quận 9', 'TP. Hồ Chí Minh'], ['Phường Long Bình, Thủ Đức', 'TP. Hồ Chí Minh'],
    ['q.7 nha shop', 'TP. Hồ Chí Minh'], ['Quận Cầu Giấy', 'Hà Nội'], ['Dĩ An, Bình Dương', 'TP. Hồ Chí Minh'],
    ['Phường Long Bình, thành phố Thủ Đức nhe shop', 'TP. Hồ Chí Minh'], ['Thành phố thủ đức nhe', 'TP. Hồ Chí Minh'],
    ['thành phố Vũng Tàu', 'TP. Hồ Chí Minh'],
    ['Tam Kỳ, Quảng Nam', 'Đà Nẵng'], ['Đồng Xoài, Bình Phước', 'Đồng Nai'],
  ]) assert.equal(suggestProvince([text]), expected, text)
  for (const text of ['12 đường Bình Dương', '12 phố Bình Dương', 'Cầu Giấy', 'Tân Phú', '12 Lê Lợi', 'Quận 13', 'áo size 9', 'Quận 9 và Quảng Nam', '']) {
    assert.equal(suggestProvince([text]), null, text)
  }
})

test('tên xã, huyện cũ và mới được đối chiếu với tỉnh hiện tại', () => {
  for (const [text, expected] of [
    ['p. Long Bình, TP Thủ Đức', ['TP. Hồ Chí Minh']], ['phường Dĩ An', ['TP. Hồ Chí Minh']],
    ['phường Long Bình, Đồng Nai', ['Đồng Nai']], ['phường Long Bình thành phố Biên Hòa', ['Đồng Nai']],
    ['phường Long Bình', ['Cần Thơ', 'TP. Hồ Chí Minh', 'Đồng Nai']], ['huyện Củ Chi', ['TP. Hồ Chí Minh']],
    ['Dĩ An Bình Dương nhé shop', ['TP. Hồ Chí Minh']], ['12 phố Huế, Hà Nội, quận Cầu Giấy', ['Hà Nội']], ['Giao Hà Nội', []], ['thành phố Hà Nội', []],
    ['Thành phố Hải Dương', ['Hải Phòng']], ['12 xa lộ Hà Nội, Thủ Đức', ['TP. Hồ Chí Minh']],
    ['nhà mình xa trung tâm', []], ['lấy 2 quần 1 áo', []], ['xã Tân Lập, huyện Đan Phượng', ['Hà Nội']], ['phường Quán Thánh', ['Hà Nội']], ['xa tan lap huyen dan phuong', ['Hà Nội']],
    ['Ví da mini màu đen', []], ['S8.01 Vinhome Grandpark', []],
  ]) assert.deepEqual(provinceCandidates([text]).toSorted(), expected.toSorted(), text)
  assert.ok(provinceCandidates(['Phường 1']).length > 3)
  assert.equal(suggestProvince(['Phường 1']), null)
})

test('địa chỉ mới nhất quyết định, tin cũ chỉ dùng để thu hẹp', () => {
  assert.deepEqual(provinceCandidates(['Thủ Đức', 'Quận Cầu Giấy']), ['TP. Hồ Chí Minh'])
  assert.deepEqual(provinceCandidates(['phường Long Bình', 'Đồng Nai nhé']), ['Đồng Nai'])
  assert.deepEqual(provinceCandidates(['12 Lê Lợi', 'Quận 9']), ['TP. Hồ Chí Minh'])
  assert.deepEqual(provinceCandidates(['Quận 9 và Quảng Nam', 'Thủ Đức']), [])
  assert.deepEqual(provinceCandidates(['12 Lê Lợi', 'Đồng Nai nhé', 'phường Long Bình']), ['Đồng Nai'])
  assert.deepEqual(provinceCandidates(['Giao Hà Nội', 'Thủ Đức']), [])
})

test('chỉ câu trả lời "đúng" rõ ràng được tính là xác nhận', () => {
  for (const text of ['Đúng', 'đúng rồi shop', 'Dạ đúng ạ', 'Vâng', 'Phải rồi', 'Ok', 'Chính xác']) assert.equal(isPlainYes(text), true, text)
  for (const text of ['Không', 'Không đúng', 'Đúng không?', 'Đúng nhưng đổi size', 'Hà Nội', 'Chưa', '']) assert.equal(isPlainYes(text), false, text)
})
