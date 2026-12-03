import { RiskBadge } from '@/components/flowy'
import { Badge } from '@/components/ui/badge'
import type { OrderRisk, OrderStatus } from '@/lib/orders'

import { statusLabels } from './statusLabels'
export function StatusBadge({ status }: { status: OrderStatus }) {
  return <Badge variant={status === 'AWAITING_PAYMENT' ? 'risk-mid' : status === 'PAID' ? 'risk-low' : 'outline'}>{statusLabels[status]}</Badge>
}

/** Đơn cần chủ shop kiểm tra. Trạng thái thanh toán vẫn hiện riêng bằng StatusBadge. */
export function ReviewBadge({ level }: { level?: OrderRisk }) {
  if (level === 'HIGH') return <RiskBadge level="high" label="Nghi lừa đảo" />
  return level === 'MEDIUM' ? <RiskBadge level="mid" label="Cần kiểm tra chuyển khoản" /> : null
}
