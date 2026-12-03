import assert from 'node:assert/strict'
import { test } from 'node:test'
import { customerImage, previewText } from '../src/features/messenger/messageImages.ts'

test('chỉ nhận ảnh từ máy chủ file của Meta', () => {
  const url = 'https://scontent.xx.fbcdn.net/v/a.png?oe=1'
  assert.equal(customerImage(`[image] ${url}`), url)
  for (const content of ['[image] https://example.com/a.png', '[image] https://fbcdn.net.example.com/a.png', '[image] http://scontent.xx.fbcdn.net/a.png',
    `xem ${url}`, `[video] ${url}`, '[image]']) {
    assert.equal(customerImage(content), null, content)
  }
})

test('dòng xem trước không hiện đường dẫn ảnh', () => {
  assert.equal(previewText('[image] https://scontent.xx.fbcdn.net/a.png'), 'Đã gửi một ảnh')
  assert.equal(previewText('chào shop'), 'chào shop')
  assert.equal(previewText(null), null)
})
