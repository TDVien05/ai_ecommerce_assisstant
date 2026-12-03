import type { ReportData } from './reportData'

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// Thư viện xuất file nặng nên chỉ tải khi người dùng bấm nút.
export async function exportReportPdf(data: ReportData, filename: string): Promise<void> {
  const [{ pdf }, report, fontsModule] = await Promise.all([import('@react-pdf/renderer'), import('./reportPdf'), import('pdfmake/build/vfs_fonts')])
  const fonts = ((fontsModule as unknown as { default?: Record<string, string> }).default ?? fontsModule) as unknown as Record<string, string>
  report.registerReportFonts({ regular: fonts['Roboto-Regular.ttf'], bold: fonts['Roboto-Medium.ttf'] })
  download(await pdf(report.reportDocument(data)).toBlob(), filename)
}

export async function exportReportExcel(data: ReportData, filename: string): Promise<void> {
  const Excel = await import('exceljs')
  const workbook = new Excel.Workbook()
  const add = (name: string, header: string[], rows: Array<Array<string | number>>, widths: number[]) => {
    const sheet = workbook.addWorksheet(name)
    sheet.columns = widths.map((width) => ({ width }))
    for (const line of [`Kỳ: ${data.periodLabel} · Đơn vị tính: đồng`, `Nguồn: ${data.source} · Cập nhật ${data.updatedAt}`, ...data.notes]) sheet.addRow([line])
    sheet.addRow([])
    sheet.addRow(header).font = { bold: true }
    for (const values of rows) sheet.addRow(values).eachCell((cell) => { if (typeof cell.value === 'number') cell.numFmt = '#,##0' })
  }
  add('Tổng quan', ['Chỉ số', 'Giá trị'], data.totals.map((total) => [total.label, total.value ?? 'Chưa đủ dữ liệu']), [48, 20])
  add('Theo ngày', ['Ngày', 'Doanh thu'], data.points.map((point) => [point.date, point.revenue]), [16, 20])
  add('Sản phẩm', ['Sản phẩm', 'Số lượng', 'Doanh thu'], data.products.map((product) => [product.name, product.quantity, product.revenue]), [48, 12, 20])
  const buffer = await workbook.xlsx.writeBuffer()
  download(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), filename)
}
