import assert from 'node:assert/strict'
import { test } from 'node:test'
import { redactOwnerText, redactStatementText, hasSensitiveDraftNumber } from '../src/lib/sensitiveText.js'

test('redaction keeps dates, money and references while masking account numbers in context', () => {
  const ordinary = ['Tien hang ngay 28/11/2026', 'Khach chuyen 250.000 don DH8F3K2A', 'FT24012345678', 'csv-1-2401234567890']
  for (const text of ordinary) {
    assert.equal(redactOwnerText(text), text)
    assert.equal(redactStatementText(text), text)
    assert.equal(redactStatementText(text, { reference: true }), text)
  }
  const account = '24012345678'
  for (const label of ['STK', 'tài khoản', 'số TK']) {
    const text = `${label}: ${account}`
    const expected = `${label}: *******5678`
    assert.equal(redactStatementText(text), expected)
    assert.equal(redactStatementText(text, { reference: true }), expected)
  }
  const ownerRequest = `Tài khoản ${account}, đơn DH8F3K2A, tiền 250000 đồng ngày 28/11/2026`
  assert.equal(redactOwnerText(ownerRequest), 'Tài khoản *******5678, đơn DH8F3K2A, tiền 250000 đồng ngày 28/11/2026')
  assert.equal(redactStatementText(account), '*******5678')
  assert.equal(redactStatementText(account, { reference: true }), account)
  assert.equal(hasSensitiveDraftNumber(`Khách đã hỏi về ${account}`), true)
  assert.equal(hasSensitiveDraftNumber(`Chi ${account} đồng`), false)
  assert.equal(hasSensitiveDraftNumber('Mã đơn DH8F3K2A'), false)
})
