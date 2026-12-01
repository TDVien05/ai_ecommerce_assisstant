import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isOrderAgreement } from '../src/services/messenger/order-agreement.js'

test('câu đồng ý rõ ràng xác nhận đơn', () => {
  for (const text of [
    'Đồng ý', 'đồng ý', 'dong y', 'Ok đồng ý', 'OK, đồng ý nhé!', 'Dạ em đồng ý ạ', 'Mình đồng ý đặt đơn',
    'Đồng ý đặt hàng nha shop', 'Chốt đơn', 'Ok chốt', 'Xác nhận đặt đơn', 'Đồng ý 👍', 'Đồng ý'.normalize('NFD'),
  ]) assert.equal(isOrderAgreement(text), true, text)
})

test('từ chối, câu hỏi, yêu cầu sửa và câu mơ hồ để mô hình xử lý', () => {
  for (const text of [
    'Không đồng ý', 'Chưa đồng ý đâu', 'Đồng ý?', 'Đồng ý nhưng đổi sang size M', 'Đồng ý, giao thêm 1 cái nữa',
    'Chốt giá bao nhiêu', 'Ok', 'Ừ', 'Khoan đã', 'Shop lên đơn cho em', 'Tôi không chốt', '', null, undefined, 'đồng ý '.repeat(20),
  ]) assert.equal(isOrderAgreement(text), false, String(text))
})
