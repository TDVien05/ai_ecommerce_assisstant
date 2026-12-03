import { Document, Font, Page, StyleSheet, Text, View } from '@react-pdf/renderer'
import { createElement as h, type FunctionComponent, type ReactNode } from 'react'
import ReactPDFChart from 'react-pdf-charts'
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import { compactVnd } from '../../lib/compactMoney.ts'
import { dayText, type ReportData } from './reportData.ts'

const money = (value: number | null) => (value === null ? 'Chưa đủ dữ liệu' : `${new Intl.NumberFormat('vi-VN').format(value).replace('-', '−')} đ`)

const styles = StyleSheet.create({
  page: { fontFamily: 'Roboto', fontSize: 9, paddingTop: 32, paddingHorizontal: 32, paddingBottom: 44 },
  title: { fontSize: 16, fontWeight: 700, marginBottom: 4 },
  heading: { fontSize: 12, fontWeight: 700, marginTop: 16, marginBottom: 6 },
  muted: { color: 'gray', marginBottom: 2 },
  note: { marginTop: 6 },
  row: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: 'lightgray', paddingVertical: 4, gap: 8 },
  name: { flexGrow: 1, flexBasis: 0 },
  number: { width: 100, textAlign: 'right' },
  bold: { fontWeight: 700 },
  footer: { position: 'absolute', bottom: 20, left: 32, right: 32, textAlign: 'center', color: 'gray' },
})

/** Phông phải có dấu tiếng Việt; Helvetica mặc định của react-pdf không có. */
export function registerReportFonts(fonts: { regular: string; bold: string }) {
  Font.register({ family: 'Roboto', fonts: [{ src: `data:font/ttf;base64,${fonts.regular}` }, { src: `data:font/ttf;base64,${fonts.bold}`, fontWeight: 700 }] })
  Font.registerHyphenationCallback((word) => [word])
}

function row(key: string | number, cells: ReactNode[], bold = false) {
  return h(View, { key, style: styles.row, wrap: false }, ...cells.map((cell, index) =>
    h(Text, { key: index, style: [index ? styles.number : styles.name, bold ? styles.bold : {}] }, cell)))
}

// Kiểu của Recharts 2 không khớp createElement của React 19.
const loose = (component: unknown) => component as FunctionComponent<Record<string, unknown>>

function chart(points: ReportData['points']) {
  const tick = { fontFamily: 'Roboto', fontSize: 8, fill: 'black' }
  return h(ReactPDFChart, null,
    h(BarChart, { width: 520, height: 200, data: points.map((point) => ({ label: dayText(point.date, false), value: point.revenue })) },
      h(CartesianGrid, { stroke: 'lightgray', vertical: false }),
      h(loose(XAxis), { dataKey: 'label', tick, tickLine: false, interval: Math.ceil(points.length / 10) - 1 }),
      h(loose(YAxis), { tick, tickLine: false, axisLine: false, width: 56, tickFormatter: compactVnd }),
      h(loose(Bar), { dataKey: 'value', fill: 'darkgreen', maxBarSize: 36, isAnimationActive: false })))
}

export function reportDocument(data: ReportData) {
  return h(Document, { title: `Báo cáo ${data.periodLabel}`, language: 'vi' },
    h(Page, { size: 'A4', style: styles.page },
      h(Text, { style: styles.title }, 'Báo cáo bán hàng'),
      h(Text, { style: styles.muted }, `Kỳ: ${data.periodLabel} · Đơn vị tính: đồng`),
      h(Text, { style: styles.muted }, `Nguồn: ${data.source} · Cập nhật ${data.updatedAt}`),
      ...data.notes.map((note) => h(Text, { key: note, style: styles.note }, note)),
      h(Text, { style: styles.heading }, 'Tổng quan'),
      ...data.totals.map((total) => row(total.label, [total.label, money(total.value)])),
      h(Text, { style: styles.heading, minPresenceAhead: 220 }, 'Doanh thu theo ngày'),
      data.points.length ? h(View, { wrap: false }, chart(data.points)) : h(Text, null, 'Chưa có doanh thu theo ngày.'),
      ...(data.points.length ? [row('head', ['Ngày', 'Doanh thu'], true), ...data.points.map((point) => row(point.date, [dayText(point.date), money(point.revenue)]))] : []),
      h(Text, { style: styles.heading, minPresenceAhead: 60 }, 'Sản phẩm bán chạy'),
      ...(data.products.length ? [row('head-products', ['Sản phẩm', 'Số lượng', 'Doanh thu'], true), ...data.products.map((product, index) => row(index, [product.name, String(product.quantity), money(product.revenue)]))] : [h(Text, { key: 'none' }, 'Chưa có sản phẩm bán trong kỳ.')]),
      h(Text, { style: styles.footer, fixed: true, render: ({ pageNumber, totalPages }: { pageNumber: number; totalPages: number }) => `Trang ${pageNumber}/${totalPages}` })))
}
