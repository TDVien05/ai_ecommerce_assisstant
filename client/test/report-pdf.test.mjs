import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { renderToBuffer } from '@react-pdf/renderer'
import { registerReportFonts, reportDocument } from '../src/features/reports/reportPdf.ts'
import { dayText } from '../src/features/reports/reportData.ts'
import { compactVnd } from '../src/lib/compactMoney.ts'

test('nhãn ngày và tiền trên trục biểu đồ', () => {
  assert.equal(dayText('2026-12-03'), '03/12/2026')
  assert.equal(dayText('2026-12-03', false), '03/12')
  assert.equal(compactVnd(1_200_000), '1,2 tr')
  assert.equal(compactVnd(0), '0')
})

test('tạo được file PDF có phông tiếng Việt và biểu đồ', async () => {
  const fonts = createRequire(import.meta.url)('pdfmake/build/vfs_fonts.js')
  registerReportFonts({ regular: fonts['Roboto-Regular.ttf'], bold: fonts['Roboto-Medium.ttf'] })
  const points = Array.from({ length: 31 }, (_, i) => ({ date: `2026-10-${String(i + 1).padStart(2, '0')}`, revenue: (i + 1) * 100_000 }))
  const buffer = await renderToBuffer(reportDocument({
    periodLabel: '01/10/2026 – 31/10/2026', updatedAt: '03/12/2026', source: 'sổ thu chi', notes: ['Chưa đủ dữ liệu để tính lãi.'],
    totals: [{ label: 'Doanh thu', value: 4_960_000 }, { label: 'Lãi tạm tính', value: null }],
    points, products: [{ name: 'Ví da bò màu nâu', quantity: 3, revenue: 480_000 }],
  }))
  assert.equal(buffer.subarray(0, 4).toString(), '%PDF')
  assert.match(buffer.toString('latin1'), /Roboto/)
})
