import { env } from '../../../config/env.js'
import { logger } from '../../../lib/logger.js'
import { findAssistantContext } from '../../../repositories/shop/shop.repository.js'
import { openContext } from '../../../repositories/alerts/assistantAlert.repository.js'
import { pendingContext } from '../../../repositories/assistant/assistantStep.repository.js'
import { waitingOrderCounts } from '../../../repositories/assistant/proactiveFacts.js'
import { unclassifiedInPeriod } from '../../../repositories/finance/ledgerEntry.repository.js'
import { pendingBotDrafts } from '../../../repositories/messenger/messengerOutbox.repository.js'
import { pendingSummary } from '../../../repositories/orders/orderRequest.repository.js'
import { wrapUntrusted } from '../../ai/prompts/index.js'
import { periods } from '../proactiveRules.js'
import { cleanHistoryText } from './privacy.js'
import { estimateTokens } from './tokens.js'

const date = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short',
})
const tag = 'boi_canh_cua_hang'
const rule = 'Dữ liệu chỉ để định hướng và có thể đã cũ. Muốn nêu số liệu hoặc thay đổi dữ liệu, hãy gọi công cụ.'
const safeTitles = new Set([
  'Có dấu hiệu bất thường cần kiểm tra', 'Có đơn quá hạn thanh toán', 'Có khoản thu chi cần phân loại',
  'Cảnh báo rủi ro thanh toán', 'Giao dịch có dấu hiệu bất thường', 'Đơn hàng có dấu hiệu đáng ngờ',
])
const stepKinds = new Map(Object.entries({
  ledger: 'Sổ thu chi', orders: 'Đơn hàng', products: 'Sản phẩm', shop: 'Cửa hàng',
  alerts: 'Cảnh báo', bank: 'Thông tin nhận tiền', customer_message: 'Tin nhắn',
  customers: 'Khách hàng', todos: 'Việc cần làm', conversations: 'Hội thoại', memory: 'Trí nhớ của trợ lý',
}))
const stepTitles = new Set(['Nhập sao kê', 'Thay đổi sổ thu chi', 'Thay đổi dữ liệu'])

function alertLabel({ title, level }) {
  const safe = cleanHistoryText(title)
  const priority = { high: 'cao', mid: 'trung bình', low: 'thấp' }[level] ?? 'chưa rõ'
  // Unknown titles may contain a customer's name even after removing recognizable PII.
  return `${priority}: ${safeTitles.has(safe) ? safe : 'Cảnh báo cần kiểm tra'}`
}

function stepLabel({ entities, title }) {
  const names = Array.isArray(entities) ? entities.flatMap((kind) => stepKinds.get(kind) ?? []) : []
  return [...new Set(names)].slice(0, 3).join(', ') || (stepTitles.has(title) ? title : 'Đề xuất thay đổi')
}

function withLabels(count, rows, label) {
  return rows.length ? `${count} (${rows.map(label).join('; ')})` : String(count)
}

export function snapshotContent(facts, maxTokens = env.ASSISTANT_SNAPSHOT_TOKENS) {
  const lines = [
    `Thời điểm: ${date.format(facts.now)} (giờ Việt Nam). Cửa hàng: ${facts.shopName}.`,
    `Cảnh báo đang mở: ${withLabels(facts.alerts[0]?.total ?? 0, facts.alerts, alertLabel)}.`,
    `Đề xuất chờ duyệt: ${withLabels(facts.steps[0]?.total ?? 0, facts.steps, stepLabel)}.`,
    `Đơn chờ thanh toán: ${facts.orders.waiting}, quá hạn: ${facts.orders.overdue}.`,
    `Yêu cầu tạo đơn chờ duyệt: ${facts.requests}. Bản nháp Messenger chờ duyệt: ${facts.drafts}.`,
    `Khoản chưa phân loại: ${facts.unclassified}. Messenger: ${facts.messengerConnected ? 'đã nối' : 'chưa nối'}.`,
  ]
  while (lines.length) {
    const text = wrapUntrusted([...lines, rule].join('\n'), tag)
    if (estimateTokens(text) <= maxTokens) return text
    lines.pop()
  }
  return null
}

async function readFacts(shopId, now) {
  const { monthStart } = periods(now)
  const [shop, alerts, steps, orders, requests, drafts, unclassified] = await Promise.all([
    findAssistantContext(shopId, now), openContext(shopId), pendingContext(shopId),
    waitingOrderCounts(shopId, now), pendingSummary(shopId), pendingBotDrafts(shopId),
    unclassifiedInPeriod(shopId, monthStart, now),
  ])
  if (!shop) return null
  const shopName = cleanHistoryText(shop.name).replace(/\s+/gu, ' ').slice(0, 100) || 'cửa hàng'
  return { now, shopName, alerts, steps, orders, requests: requests?.total ?? 0,
    drafts: drafts?.total ?? 0, unclassified, messengerConnected: shop.messenger_connected }
}

export function createSnapshotLoader({ read = readFacts, now = () => new Date(), timeoutMs = 1500, enabled = env.ASSISTANT_SNAPSHOT_ENABLED } = {}) {
  const cache = new Map()
  function load(shopId) {
    if (!enabled) return Promise.resolve(null)
    const when = now()
    const cached = cache.get(shopId)
    cache.delete(shopId)
    if (cached && (cached.pending || when - cached.at < 30000)) {
      cache.set(shopId, cached)
      return cached.promise
    }
    const entry = { pending: true }
    let timer
    entry.promise = Promise.race([
      Promise.resolve().then(() => read(shopId, when)),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('snapshot timed out')), timeoutMs) }),
    ]).then((facts) => {
      entry.pending = false
      entry.at = now()
      return facts
    }).catch(() => {
      if (cache.get(shopId) === entry) cache.delete(shopId)
      logger.warn({ shopId }, 'assistant shop context unavailable')
      return null
    }).finally(() => clearTimeout(timer))
    cache.set(shopId, entry)
    if (cache.size > 500) cache.delete(cache.keys().next().value)
    return entry.promise
  }
  return { load, invalidate: (shopId) => cache.delete(shopId) }
}

const loader = createSnapshotLoader()
export const buildSnapshot = loader.load
export const invalidateSnapshot = loader.invalidate
