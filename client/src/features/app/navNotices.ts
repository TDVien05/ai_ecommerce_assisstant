// Việc đang chờ chủ shop ở từng trang chức năng, tính từ dữ liệu máy chủ trả về.
import type { NavNotice } from '@/components/flowy'
import type { Alert } from '@/lib/alerts'
import type { Conversation } from '@/lib/conversations'
import type { Order } from '@/lib/orders'

/** Nguồn nào chưa tải được thì bỏ trống. */
export type NavData = { paidOrders?: Order[]; orders?: Order[]; alerts?: Alert[]; conversations?: Conversation[] }

const total = (items: Conversation[], key: 'pendingDrafts' | 'pendingOrders' | 'careReports') => items.reduce((sum, item) => sum + (item[key] ?? 0), 0)

function notice(parts: [number, string][], tone?: 'alert'): NavNotice | undefined {
  const waiting = parts.filter(([count]) => count > 0)
  if (!waiting.length) return undefined
  return { count: waiting.reduce((sum, [count]) => sum + count, 0), detail: waiting.map(([count, label]) => `${count} ${label}`).join(', '), tone }
}

/** Theo id trang chức năng. */
export function navNotices({ paidOrders = [], orders = [], alerts = [], conversations = [] }: NavData): Record<string, NavNotice | undefined> {
  const openAlerts = alerts.filter((alert) => alert.status === 'OPEN')
  // Cờ rủi ro nằm lại trên đơn; việc kiểm tra chỉ còn chờ khi cảnh báo của đơn chưa được tạm giữ hay bỏ qua.
  const unchecked = new Set(openAlerts.map((alert) => alert.orderId))
  const review = orders.filter((order) => (order.status === 'AWAITING_PAYMENT' || order.status === 'EXPIRED') && (order.riskLevel === 'HIGH' || order.riskLevel === 'MEDIUM') && unchecked.has(order.id))
  return {
    orders: notice([[paidOrders.length, 'đơn đã thanh toán chờ giao'], [review.length, 'đơn cần kiểm tra chuyển khoản']]),
    fraud: notice([[openAlerts.length, 'cảnh báo chưa xử lý']], 'alert'),
    messenger: notice([[total(conversations, 'pendingDrafts'), 'bản nháp chờ duyệt'], [total(conversations, 'pendingOrders'), 'đơn chờ xác nhận'], [total(conversations, 'careReports'), 'báo cáo chăm sóc chưa đọc']]),
  }
}
