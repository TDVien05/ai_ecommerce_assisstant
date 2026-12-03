import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canOpen, STAFF_PAGES } from '../src/features/auth/access.ts'

test('nhân viên không mở được sổ thu chi, báo cáo, nguồn dữ liệu và cài đặt', () => {
  for (const page of ['ledger', 'reports', 'sources', 'settings', 'hub']) assert.equal(canOpen('STAFF', page), false, page)
  assert.deepEqual(STAFF_PAGES.filter((page) => canOpen('STAFF', page)), ['orders', 'products', 'fraud', 'messenger'])
  assert.equal(canOpen('OWNER', 'ledger'), true)
})
