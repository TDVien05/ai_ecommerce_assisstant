import { formatTime } from './view.js'

const date = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' })
const expenseNames = { ADS: 'quảng cáo', SHIPPING: 'vận chuyển', OTHER: 'chi phí khác', SALES: 'chi phí bán hàng' }

function overviewNote(report) {
  if (!report.totalCount) return 'Kỳ này chưa có khoản thu chi. Bạn có thể bắt đầu bằng cách ghi sổ hoặc nhập sao kê.'
  let conclusion
  if (!report.classifiedCount && !report.unknownCount) conclusion = 'Mình chưa thấy khoản doanh thu hoặc chi phí kinh doanh đã phân loại trong kỳ.'
  else if (report.netProfit === null) {
    const missing = []
    if (report.unknownCount) missing.push(`${report.unknownCount} khoản cần phân loại`)
    if (report.missingCostCount) missing.push(`${report.missingCostCount} khoản doanh thu cần bổ sung hoặc kiểm tra giá vốn`)
    conclusion = missing.length
      ? `Mình chưa tính được lãi vì còn ${missing.join(' và ')}.`
      : 'Mình chưa tính được lãi vì thiếu giá vốn hàng đã bán.'
  } else {
    const result = report.netProfit > 0 ? 'có lãi' : report.netProfit < 0 ? 'đang lỗ' : 'đang hòa vốn'
    conclusion = `Theo số đã ghi, kỳ này ${result}.`
  }
  const category = expenseNames[report.largestOperatingCategory]
  const expense = category
    ? `Khoản chi vận hành lớn nhất là ${category}.`
    : 'Sổ chưa có chi phí vận hành đã phân loại trong kỳ.'
  const suggestion = report.unknownCount
    ? 'Bạn có thể yêu cầu mình chuẩn bị đề xuất phân loại.'
    : report.missingCostCount
      ? 'Bạn có thể kiểm tra giá vốn từng mặt hàng đã bán.'
      : category
        ? `Bạn có thể xem lại các khoản ${category} trên trang Sổ thu chi.`
        : 'Bạn có thể kiểm tra xem các khoản chi đã được ghi đầy đủ chưa.'
  return `${conclusion} ${expense} ${suggestion}`
}

function summaryCard(report, label) {
  const revenue = { label: 'Doanh thu', value: report.revenue }
  const expenses = { label: 'Chi phí vận hành', value: report.operatingExpenses }
  const cost = report.cost === null ? [] : [{ label: 'Giá vốn hàng đã bán', value: report.cost }]
  const profit = report.netProfit === null ? [] : [{ label: 'Lãi tạm tính', value: report.netProfit }]
  return {
    type: 'resultCard',
    metrics: [revenue, expenses, ...profit],
    details: [...cost, { label: 'Tiền đã chi mua hàng (không trừ thêm vào lãi)', value: report.inventorySpend }],
    source: `${label} (${date.format(new Date(report.from))} đến trước ${date.format(new Date(report.to))}) · Sổ thu chi và đơn hàng`,
    updatedAt: formatTime(new Date(report.updatedAt)),
    how: [revenue, ...cost.map((item) => ({ ...item, label: `Trừ ${item.label.toLocaleLowerCase('vi-VN')}` })),
      { ...expenses, label: 'Trừ chi phí vận hành' }, ...profit.map((item) => ({ ...item, total: true }))],
  }
}

function cashflowCard(report, label) {
  const metrics = [{ label: 'Tiền vào', value: report.cashIn }, { label: 'Tiền ra', value: report.cashOut }]
  return {
    type: 'resultCard', metrics, how: metrics,
    source: `${label} · Sổ thu chi, gồm cả khoản cá nhân`,
    updatedAt: formatTime(new Date(report.updatedAt)),
  }
}

export function businessReportBlocks({ current, previous, view }) {
  const cards = []
  for (const [label, report] of [['Kỳ đã chọn', current], ['Kỳ so sánh', previous]]) {
    if (!report) continue
    if (!report.totalCount) {
      if (previous || view === 'cashflow') cards.push({ type: 'text', text: `${label} chưa có khoản thu chi.` })
      continue
    }
    cards.push(view === 'cashflow' ? cashflowCard(report, label) : summaryCard(report, label))
  }
  if (view === 'cashflow') return cards
  const text = overviewNote(current)
  const note = previous?.totalCount && previous.netProfit === null
    ? `${text} Kỳ so sánh còn thiếu dữ liệu để tính lãi.`
    : text
  return [{ type: 'text', text: note }, ...cards]
}
