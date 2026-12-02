import { entities } from '../query-entities.js'
import { cleanHistoryText } from './privacy.js'

const TOOL_LIMIT = 900
const TURN_LIMIT = 2500
const ROW_LIMIT = 10
const safeName = /^[a-z][a-z0-9_]{0,39}$/i
const internalId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const orderCode = /^DH[A-Z0-9]{3,12}$/i
const dateText = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/
const bookCode = /^S[123][a-e]-HKD$/
const enumFields = new Set(['status', 'type', 'kind', 'channel', 'level', 'role', 'source', 'action', 'page', 'view', 'period', 'tab'])
const privateFields = /(?:phone|address|password|passcode|token|secret|account|email|psid|credential|auth|api.?key|customerName|shippingName)/i
const numericFields = /^(?:amount|total|count|size|limit|income|expense|expenses|revenue|netProfit|difference|quantity|unitPrice|unitCost|lineTotal|price|cost|stock|subtotal|shippingFee|unknownCount|totalCount|classifiedCount|year|(?:count|sum|avg|min|max)_(?:amount|total|subtotal|quantity|unitPrice|unitCost|lineTotal|price|cost|stock|size))$/

function clip(text, limit) {
  return text.length > limit ? text.slice(0, limit - 1).trimEnd() + '…' : text
}

function safeValue(field, value, entity) {
  if (value == null || privateFields.test(field)) return undefined
  if (numericFields.test(field) && Number.isSafeInteger(value)) return value
  if (typeof value === 'boolean') return value
  if (typeof value !== 'string') return undefined
  if (/^(?:id|orderId|conversationId|customerId|fileId|stepId)$/.test(field) && internalId.test(value)) return value
  if (/^(?:code|orderCode|paymentCode)$/.test(field) && (orderCode.test(value) || bookCode.test(value))) return value
  if (/^(?:from|to|compareFrom|compareTo|.*At|date)$/.test(field) && dateText.test(value)) return value
  if (field === 'category' && entity === 'ledger' && /^(?:SALES|SHIPPING|ADS|INVENTORY|OTHER)$/.test(value)) return value
  if (enumFields.has(field) && /^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(value) && !/\d{6}/.test(value)) return value
  return undefined
}

function projectValues(value, fields, entity) {
  return Object.fromEntries(fields.flatMap((field) => {
    const item = safeValue(field, value?.[field], entity)
    return item === undefined ? [] : [[field, item]]
  }))
}

function queryInput(input, columns) {
  const entity = Object.hasOwn(entities, input.entity ?? '') ? input.entity : undefined
  const fields = entities[entity]?.fields ?? {}
  const filters = (input.filters ?? []).flatMap(({ field, op, value }) => {
    if (!Object.hasOwn(fields, field) || privateFields.test(field) || !/^(?:eq|ne|gt|gte|lt|lte|contains)$/.test(op)) return []
    return [{ field, op, value: safeValue(field, value, entity) ?? '[đã lược]' }]
  })
  return {
    ...(entity ? { entity } : {}),
    fields: (input.fields ?? []).filter((field) => columns.includes(field)),
    filters,
    ...(Number.isSafeInteger(input.limit) ? { limit: input.limit } : {}),
  }
}

function boundedRows(title, rows) {
  let result = clip(title, TOOL_LIMIT)
  for (const row of rows.slice(0, ROW_LIMIT)) {
    const line = row.map((item) => item ?? '—').join('\t')
    if (!row.length || result.length + line.length + 1 > TOOL_LIMIT) break
    result += '\n' + line
  }
  return result
}

function period(value) {
  return [value?.from, value?.to].map((date) => dateText.test(date ?? '') ? date : '?').join(' → ')
}

const integer = (value) => Number.isSafeInteger(value) ? String(value) : 'chưa tính được'
const reportTotals = (data) => `doanh thu ${integer(data?.revenue)}, chi phí ${integer(data?.expenses)}, lợi nhuận ${integer(data?.netProfit)}`
const activity = (data) => data ? `${integer(data.count)} mục, tổng ${integer(data.amount)} VND` : 'chưa có'

function genericData(value, depth = 0) {
  if (depth > 3 || value == null) return null
  if (Array.isArray(value)) return value.slice(0, ROW_LIMIT).map((item) => genericData(item, depth + 1))
  if (typeof value !== 'object') return typeof value === 'boolean' ? value : '[đã lược]'
  return Object.fromEntries(Object.entries(value).filter(([key]) => safeName.test(key) && !privateFields.test(key)).slice(0, 16)
    .map(([key, item]) => [key, safeValue(key, item) ?? (typeof item === 'object' ? genericData(item, depth + 1) : '[đã lược]')]))
}

/** Keep typed business values. Free-text cells and unneeded inputs may contain customer data. */
export function digestToolResult(name, input = {}, modelData = {}) {
  if (!safeName.test(name) || !modelData || typeof modelData !== 'object') return null
  let safeInput = projectValues(input, ['from', 'to', 'compareFrom', 'compareTo', 'view', 'period', 'type', 'status', 'code', 'paymentCode', 'action', 'page', 'fileId', 'stepId'])
  let digest
  switch (name) {
    case 'get_report': {
      const { current, previous, difference, view } = modelData
      digest = [
        `${period(current)} (${view === 'cashflow' ? 'cashflow' : 'overview'}): ${reportTotals(current)}`,
        previous && `Kỳ so sánh ${period(previous)}: ${reportTotals(previous)}`,
        difference && `Chênh lệch: ${reportTotals(difference)}`,
      ].filter(Boolean).join('\n')
      break
    }
    case 'query_data': {
      const columns = (modelData.columns ?? []).flatMap(({ key }, index) => safeName.test(key) ? [{ key, index }] : [])
      const keys = columns.map(({ key }) => key)
      safeInput = queryInput(input, keys)
      // The caller maps modelRows to rows before passing the payload to the model.
      const rows = modelData.modelRows ?? modelData.rows ?? []
      const filters = safeInput.filters.map(({ field, op, value }) => [field, op, value])
      const header = `${safeInput.entity ?? 'dữ liệu'}; ${rows.length} dòng trả về, giới hạn ${integer(modelData.limit)}; cột ${keys.join(', ')}`
      const filterTitle = filters.length ? '\nBộ lọc: ' + clip(JSON.stringify(filters), 220) : ''
      digest = boundedRows(header + filterTitle, rows.slice(0, ROW_LIMIT).map((row) =>
        columns.map(({ key, index }) => key === 'id' && !safeInput.fields.includes('id')
          ? null
          : safeValue(key, row[index], safeInput.entity) ?? null)))
      break
    }
    case 'list_orders':
    case 'get_order': {
      const items = name === 'get_order' ? [modelData] : modelData.items ?? []
      digest = boundedRows(`${items.length} đơn trả về (mã thanh toán, trạng thái, tổng tiền VND, ID)`,
        items.slice(0, ROW_LIMIT).map((item) => ['paymentCode', 'status', 'total', 'id'].map((field) => safeValue(field, item[field]) ?? null)))
      break
    }
    case 'list_ledger': {
      const items = modelData.items ?? []
      const title = `${period(modelData)}; ${items.length} khoản${modelData.limited ? ' trong giới hạn' : ''}. Tổng thu ${integer(modelData.totals?.income)}, tổng chi ${integer(modelData.totals?.expense)} VND.\nID, loại, số tiền, nhóm, ngày`
      digest = boundedRows(title, items.slice(0, ROW_LIMIT).map((item) => [
        ...['id', 'type', 'amount', 'category'].map((field) => safeValue(field, item[field], 'ledger') ?? null),
        safeValue('occurredAt', item.occurredAt)?.slice(0, 10) ?? null,
      ]))
      break
    }
    case 'get_summary':
      digest = `${period(modelData)}; doanh thu ${integer(modelData.revenue)}, chi phí ${integer(modelData.expenses)}, còn lại ${integer(modelData.difference)} VND. Chưa phân loại: ${integer(modelData.unknownCount)}.`
      break
    case 'get_activity':
      digest = `${period(modelData)}; thu ${activity(modelData.income)}; chi ${activity(modelData.expense)}; đơn hàng ${activity(modelData.orderTotal)}.`
      break
    case 'ledger_book':
    case 'export_ledger_book': {
      const action = safeValue('action', modelData.action)
      const code = safeValue('code', modelData.code)
      const codes = modelData.items?.map((item) => safeValue('code', item.code)).filter(Boolean).join(', ')
      if (action === 'threshold') digest = `Doanh thu kinh doanh năm ${integer(modelData.year)}: ${integer(modelData.revenue)} VND.`
      else if (codes) digest = `Mẫu sổ ${codes}.`
      else digest = [action ?? 'xuất sổ', code, modelData.from && period(modelData), Number.isSafeInteger(modelData.count) && `${modelData.count} dòng`].filter(Boolean).join(' · ')
      break
    }
    case 'open_page': {
      const filters = projectValues(modelData.filters, ['period', 'type', 'tab', 'code', 'status'])
      digest = `Mở trang ${safeValue('page', modelData.page) ?? '?'}, bộ lọc ${JSON.stringify(filters)}.`
      break
    }
    case 'statement': {
      const action = safeValue('action', modelData.action ?? input.action)
      digest = action === 'history'
        ? `Lịch sử sao kê: ${modelData.files?.length ?? 0} tệp, ${modelData.imports?.length ?? 0} lần nhập.`
        : ['Sao kê', action, safeValue('fileId', modelData.fileId), Number.isSafeInteger(modelData.rows?.length) && `${modelData.rows.length} dòng`, modelData.pending === true && 'chờ duyệt'].filter(Boolean).join(' · ')
      break
    }
    case 'propose_change':
      safeInput = {}
      digest = modelData.pending === true ? 'Đã chuẩn bị đề xuất, xem trạng thái thẻ duyệt.' : ''
      break
    default:
      digest = clip(JSON.stringify(genericData(modelData)), 600)
  }
  const text = clip(digest, TOOL_LIMIT)
  return text ? { name, input: safeInput, digest: text } : null
}

export function digestToolTrace(traces) {
  const tools = []
  for (const { name, input, modelData } of traces) {
    const tool = digestToolResult(name, input, modelData)
    if (!tool) continue
    if (JSON.stringify([...tools, tool]).length > TURN_LIMIT) break
    tools.push(tool)
  }
  return tools
}

const stepStates = { waiting: 'chờ duyệt', done: 'đã duyệt', undone: 'đã hoàn tác', failed: 'lỗi', working: 'đang xử lý' }

export function digestSteps(blocks) {
  const lines = blocks.filter((block) => block.type === 'agentStep').map((block) => {
    const title = clip(cleanHistoryText(block.title), 120) || 'Đề xuất'
    const labels = (block.steps ?? []).slice(0, 10).map(({ label }) => clip(cleanHistoryText(label), 100)).filter(Boolean)
    const result = clip(cleanHistoryText(block.doneText), 200)
    return [title, stepStates[block.state] ?? 'chưa rõ trạng thái', ...labels, result].filter(Boolean).join(' · ')
  })
  return clip(lines.join('\n'), TOOL_LIMIT)
}
