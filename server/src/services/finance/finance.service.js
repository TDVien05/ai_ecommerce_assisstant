import { withTransaction } from '../../repositories/database.js'
import { appError } from '../../errors/index.js'
import * as ledgerRepo from '../../repositories/finance/ledgerEntry.repository.js'
import { beginReportSnapshot } from '../../repositories/assistant/reportSnapshot.js'

const invalid = () => appError('BAD_REQUEST', 'Thông tin khoản sổ không hợp lệ.')
const incomplete = () => appError('FINANCE_INCOMPLETE', 'Dữ liệu chưa đủ để tính báo cáo. Vui lòng phân loại khoản sổ và bổ sung giá vốn.')
const missing = () => appError('ENTRY_NOT_FOUND', 'Không tìm thấy khoản thu chi.')
const nonManual = () => appError('ENTRY_NOT_MANUAL', 'Không thể xóa khoản thu chi tự động.')
function money(value) {
  const result = Number(value)
  if (!Number.isSafeInteger(result)) throw new Error('Unsafe integer in finance data')
  return result
}
function validatePeriod({ from, to }) { if (from && to && Date.parse(from) >= Date.parse(to)) throw invalid() }
function toEntry(row) {
  return { id: row.id, type: row.type, kind: row.kind, channel: row.channel, category: row.category, documentRef: row.document_ref, documentDate: row.document_date ? new Date(row.document_date).toISOString().slice(0, 10) : null, industry: row.industry, amount: money(row.amount), orderId: row.order_id, orderCode: row.order_code ?? null, note: row.note, occurredAt: new Date(row.occurred_at).toISOString(), manual: row.manual }
}
function checkKind(input) {
  if ((input.type === 'INCOME' && input.kind === 'EXPENSE') || (input.type === 'EXPENSE' && input.kind === 'BUSINESS_REVENUE')) throw invalid()
}

export async function getLedger(shopId, query) {
  validatePeriod(query)
  const rows = await ledgerRepo.ledger(shopId, query)
  let income = 0, expense = 0
  for (const row of rows) { if (row.type === 'INCOME') income = money(income + money(row.amount)); else expense = money(expense + money(row.amount)) }
  return { items: rows.map(toEntry), totals: { income, expense, net: money(income - expense) }, updatedAt: new Date().toISOString() }
}

export async function createEntry(shopId, input) {
  checkKind(input)
  const row = await ledgerRepo.createEntry(shopId, input)
  return { entry: toEntry(row), message: 'Đã ghi khoản thu chi.' }
}

export async function deleteEntry(shopId, id) {
  return withTransaction(async (client) => {
    const row = await ledgerRepo.findEntry(shopId, id, client, true)
    if (!row) throw missing()
    if (!row.manual) throw nonManual()
    await ledgerRepo.removeEntry(shopId, id, client)
    return { message: 'Đã xóa khoản thu chi.' }
  })
}

async function complete(shopId, query) {
  validatePeriod(query)
  const counts = await ledgerRepo.counts(shopId, query)
  if (!counts.total || counts.unknown) throw incomplete()
}

function profitSummary(row, coverage) {
  const revenue = money(row.revenue)
  const operatingExpenses = money(row.operating_expenses), inventorySpend = money(row.inventory_spend)
  const complete = coverage.classified > 0 && !coverage.unknown && !coverage.missing_cost && !row.missing_items
  const cost = complete ? money(row.cost) : null
  const grossProfit = cost === null ? null : money(revenue - cost)
  return {
    revenue, cost, grossProfit, operatingExpenses, inventorySpend,
    expenses: money(operatingExpenses + inventorySpend),
    netProfit: grossProfit === null ? null : money(grossProfit - operatingExpenses),
    largestOperatingCategory: row.largest_operating_category,
  }
}
export async function getSummary(shopId, query) {
  validatePeriod(query)
  return withTransaction(async (client) => {
    await beginReportSnapshot(client)
    const coverage = await ledgerRepo.reportCoverage(shopId, query, client)
    const row = await ledgerRepo.summary(shopId, query, client)
    const summary = profitSummary(row, coverage)
    if (summary.netProfit === null) throw incomplete()
    const orderCount = row.order_count
    return { ...summary, orderCount, aov: orderCount ? money(Math.round(money(row.order_revenue) / orderCount)) : 0 }
  })
}
export async function getTimeseries(shopId, query) {
  await complete(shopId, query)
  return { points: (await ledgerRepo.timeseries(shopId, query)).map((row) => ({ date: row.date, revenue: money(row.revenue) })) }
}
export async function getTopProducts(shopId, query) {
  await complete(shopId, query)
  return { items: (await ledgerRepo.topProducts(shopId, query)).map((row) => ({ productId: row.product_id, name: row.name, quantity: money(row.quantity), revenue: money(row.revenue) })) }
}

// Partial report: missing inputs are disclosed instead of being treated as zero.
async function partialReport(shopId, query, client) {
  validatePeriod(query)
  const coverage = await ledgerRepo.reportCoverage(shopId, query, client)
  const row = await ledgerRepo.summary(shopId, query, client)
  const points = await ledgerRepo.timeseries(shopId, { ...query, interval: 'day' }, client)
  const products = await ledgerRepo.topProducts(shopId, { ...query, limit: 5 }, client)
  return { ...profitSummary(row, coverage),
    totalCount:coverage.total,classifiedCount:coverage.classified,unknownCount:coverage.unknown,missingCostCount:coverage.missing_cost,
    cashIn:money(coverage.cash_in),cashOut:money(coverage.cash_out),
    points:points.map((item)=>({date:item.date,revenue:money(item.revenue)})),
    products:products.map((item)=>({productId:item.product_id,name:item.name,quantity:money(item.quantity),revenue:money(item.revenue)})),
    updatedAt:new Date().toISOString() }
}
export async function getPartialReports(shopId,queries) {
  return withTransaction(async(client)=>{
    await beginReportSnapshot(client)
    const reports=[]
    for(const query of queries) reports.push(await partialReport(shopId,query,client))
    return reports
  })
}
export async function getPartialReport(shopId,query) { return (await getPartialReports(shopId,[query]))[0] }
