import { useEffect, useMemo, useState } from 'react'
import { BarChart, ResultCard } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { exportReportExcel, exportReportPdf } from './exportReport'
import { dayText, type ReportData } from './reportData'
import { ReportGrid, type GridColumn } from './ReportGrid'
import { financeApi, type FinanceSummary, type TimePoint, type TopProduct, type PartialReport } from '@/lib/finance'
import { api } from '@/lib/api'
import { isReal } from '@/lib/realApi'
import { range, type Period } from '@/lib/finance/period'
import { useLocation } from 'react-router-dom'
import { subTitle } from '@/lib/typography'

type Report = { summary: Pick<PartialReport,'revenue'|'operatingExpenses'|'inventorySpend'|'cost'|'netProfit'>; points: TimePoint[]; products: TopProduct[]; unknownCount:number; missingCostCount:number; totalCount:number; classifiedCount:number; updatedAt:string }
const dayColumns: GridColumn<TimePoint>[] = [
  { field: 'date', header: 'Ngày', format: (value) => dayText(value) },
  { field: 'revenue', header: 'Doanh thu', kind: 'money' },
]
const productColumns: GridColumn<TopProduct>[] = [
  { field: 'name', header: 'Sản phẩm', width: '50%' },
  { field: 'quantity', header: 'Số lượng', kind: 'number' },
  { field: 'revenue', header: 'Doanh thu', kind: 'money' },
]
const vnDate = (time: number) => new Date(time).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' })

function toExport(report: Report, period: Period): ReportData {
  const { from, to } = range(period)
  const first = vnDate(Date.parse(from)), last = vnDate(Date.parse(to) - 1)
  const { summary } = report
  return {
    periodLabel: first === last ? first : `${first} – ${last}`,
    updatedAt: new Date(report.updatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
    source: isReal('finance') ? 'sổ thu chi và đơn hàng' : 'sổ thu chi và đơn hàng (dữ liệu mẫu)',
    notes: notesFor(report),
    totals: [
      { label: 'Doanh thu', value: summary.revenue },
      { label: 'Giá vốn hàng đã bán', value: summary.cost },
      { label: 'Chi phí vận hành', value: summary.operatingExpenses },
      { label: 'Lãi tạm tính', value: summary.netProfit },
      { label: 'Tiền đã chi mua hàng (không trừ thêm vào lãi)', value: summary.inventorySpend },
    ],
    points: report.points,
    products: report.products,
  }
}

function notesFor(report: Report): string[] {
  const notes: string[] = []
  if (!report.totalCount) notes.push('Chưa có khoản thu chi trong kỳ.')
  if (report.totalCount > 0 && !report.classifiedCount) notes.push('Chưa có khoản doanh thu hoặc chi phí kinh doanh được phân loại trong kỳ.')
  if (report.unknownCount > 0 || report.missingCostCount > 0) notes.push(`Đây là báo cáo từng phần: ${report.unknownCount} khoản chưa phân loại hoặc phân loại không hợp lệ, ${report.missingCostCount} khoản doanh thu thiếu giá vốn hoặc cần xác minh giá vốn bằng 0. Chưa đủ dữ liệu để tính lãi.`)
  if (report.classifiedCount > 0 && report.summary.netProfit === null && !report.unknownCount && !report.missingCostCount) notes.push('Chưa đủ dữ liệu để tính lãi.')
  return notes
}

export function ReportsPage() {
  const {search}=useLocation()
  const [period, setPeriod] = useState<Period>('week')
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(()=>{const value=new URLSearchParams(search).get('period');if(value==='today'||value==='week'||value==='month')setPeriod(value)},[search])
  useEffect(() => {
    let active = true
    const dates = range(period)
    const request:Promise<Report> = isReal('finance') ? api.get<PartialReport>('/finance/report',dates).then((data)=>({summary:data,points:data.points,products:data.products,unknownCount:data.unknownCount,missingCostCount:data.missingCostCount,totalCount:data.totalCount,classifiedCount:data.classifiedCount,updatedAt:data.updatedAt})) : Promise.all([financeApi.summary(dates),financeApi.timeseries(dates),financeApi.topProducts(dates)]).then(([summary,series,products]:[FinanceSummary,{points:TimePoint[]},{items:TopProduct[]}])=>({summary,points:series.points,products:products.items,unknownCount:0,missingCostCount:0,totalCount:1,classifiedCount:1,updatedAt:new Date().toISOString()}))
    request.then((data) => { if (active) { setReport(data); setError('') } }).catch((err: unknown) => { if (active) setError(err instanceof Error ? err.message : 'Không tải được báo cáo.') })
    return () => { active = false }
  }, [period, retry])
  const [query, setSearch] = useState('')
  const [exporting, setExporting] = useState<'pdf' | 'excel' | null>(null)
  const [exportError, setExportError] = useState('')
  function selectPeriod(value: Period) { if (value !== period) { setReport(null); setError(''); setPeriod(value) } }
  async function save(kind: 'pdf' | 'excel') {
    if (!report) return
    setExporting(kind); setExportError('')
    const name = `bao-cao-${range(period).from.slice(0, 10)}-${period}`
    try {
      if (kind === 'pdf') await exportReportPdf(toExport(report, period), `${name}.pdf`)
      else await exportReportExcel(toExport(report, period), `${name}.xlsx`)
    } catch { setExportError('Chưa xuất được file. Bạn thử lại nhé.') } finally { setExporting(null) }
  }
  const products = useMemo(() => (report?.products ?? []).filter((product) => product.name.toLocaleLowerCase('vi-VN').includes(query.trim().toLocaleLowerCase('vi-VN'))), [report, query])
  return <div className="flex flex-col gap-6">
    <div className="flex flex-wrap gap-2">{([['today', 'Hôm nay'], ['week', '7 ngày'], ['month', 'Tháng này']] as const).map(([value, label]) => <Button key={value} size="sm" variant={period === value ? 'default' : 'outline'} aria-pressed={period === value} onClick={() => selectPeriod(value)}>{label}</Button>)}</div>
    {error && <p role="alert">{error} <Button variant="outline" onClick={() => { setError(''); setRetry((n) => n + 1) }}>Thử lại</Button></p>}
    {!report && !error && <p>Đang tải báo cáo…</p>}
    {report && <>
      {notesFor(report).map((note) => <p key={note}>{note}</p>)}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" disabled={exporting !== null} onClick={() => save('pdf')}>{exporting === 'pdf' ? 'Đang tạo PDF…' : 'Xuất PDF'}</Button>
        <Button variant="outline" disabled={exporting !== null} onClick={() => save('excel')}>{exporting === 'excel' ? 'Đang tạo Excel…' : 'Xuất Excel'}</Button>
        {exportError && <p role="alert" className="m-0 text-destructive">{exportError}</p>}
      </div>
      <ResultCard
        metrics={[
          { label: 'Doanh thu', value: report.summary.revenue },
          { label: 'Chi phí vận hành', value: report.summary.operatingExpenses },
          ...(report.summary.netProfit === null ? [] : [{ label: 'Lãi tạm tính', value: report.summary.netProfit }]),
        ]}
        details={[
          ...(report.summary.cost === null ? [] : [{ label: 'Giá vốn hàng đã bán', value: report.summary.cost }]),
          { label: 'Tiền đã chi mua hàng (không trừ thêm vào lãi)', value: report.summary.inventorySpend },
        ]}
        source={isReal('finance') ? 'sổ thu chi và đơn hàng' : 'sổ thu chi và đơn hàng (dữ liệu mẫu)'}
        updatedAt={new Date(report.updatedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}
        how={[
          { label: 'Doanh thu', value: report.summary.revenue },
          ...(report.summary.cost === null ? [] : [{ label: 'Trừ giá vốn hàng đã bán', value: report.summary.cost }]),
          { label: 'Trừ chi phí vận hành', value: report.summary.operatingExpenses },
          ...(report.summary.netProfit === null ? [] : [{ label: 'Lãi tạm tính', value: report.summary.netProfit, total: true }]),
        ]}
      />
      <section className="flex min-w-0 flex-col gap-3"><h2 className={subTitle}>Doanh thu theo ngày</h2>
        {report.points.length ? <>
          <BarChart points={report.points.map((point) => ({ label: dayText(point.date, false), value: point.revenue }))} />
          <ReportGrid label="Doanh thu theo ngày" rows={report.points} columns={dayColumns} />
        </> : <p className="text-muted-foreground">Chưa có doanh thu theo ngày.</p>}
        <p className="text-xs text-muted-foreground">Nguồn: sổ thu chi{isReal('finance') ? '' : ' (dữ liệu mẫu)'}; xem cách tính ở thẻ tổng.</p>
      </section>
      <section className="flex min-w-0 flex-col gap-3"><h2 className={subTitle}>Sản phẩm bán chạy</h2>
        {report.products.length ? <>
          <BarChart horizontal label="Biểu đồ doanh thu theo sản phẩm; bảng số liệu ở bên dưới" points={report.products.map((product) => ({ label: product.name, value: product.revenue }))} />
          <Input aria-label="Tìm sản phẩm trong bảng" placeholder="Tìm sản phẩm" className="max-w-xs" value={query} onChange={(event) => setSearch(event.target.value)} />
          {products.length ? <ReportGrid label="Sản phẩm bán chạy" rows={products} columns={productColumns} /> : <p className="text-muted-foreground">Không có sản phẩm khớp.</p>}
        </> : <p className="text-muted-foreground">Chưa có sản phẩm bán trong kỳ.</p>}
        <p className="text-xs text-muted-foreground">Nguồn: đơn hàng đã thanh toán{isReal('finance') ? '' : ' (dữ liệu mẫu)'}.</p>
      </section>
    </>}
  </div>
}
