import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Money, RiskBadge } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { MessageImage } from '@/features/messenger/MessageImage'
import { ReviewBadge, StatusBadge } from '@/features/orders/statusLabel'
import { alertsApi, type Alert, type ReceiptEvidence } from '@/lib/alerts'
import { ordersApi, type OrderDetail } from '@/lib/orders'
import { isReal } from '@/lib/realApi'
import { eyebrowMuted } from '@/lib/typography'

const dateTime = (value: string) => new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })
const STATUS = { OPEN: 'Đang mở', HELD: 'Đã tạm giữ', DISMISSED: 'Đã đóng' } as const

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="grid gap-0.5 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-3">
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="m-0 break-words">{children}</dd>
  </div>
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="flex flex-col gap-2 border-t border-border pt-3 text-sm">
    <h3 className={`m-0 ${eyebrowMuted}`}>{title}</h3>
    {children}
  </section>
}

/** Mọi thông tin của một cảnh báo để chủ shop tự kiểm tra: lý do, ảnh khách gửi và đơn. Chỉ để xem. */
export function AlertDetailDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const [detail, setDetail] = useState<{ alert: Alert; receipt: ReceiptEvidence | null } | null>(null)
  const [order, setOrder] = useState<OrderDetail | null>(null)
  const [error, setError] = useState('')
  const [orderError, setOrderError] = useState('')
  const navigate = useNavigate()
  const showOrder = !isReal('alerts') || isReal('orders')

  useEffect(() => {
    let active = true
    alertsApi.get(id).then((found) => {
      if (!active) return
      setDetail(found)
      if (!found.alert.orderId || !showOrder) return
      ordersApi.get(found.alert.orderId)
        .then(({ order }) => { if (active) setOrder(order) })
        .catch(() => { if (active) setOrderError('Không tải được đơn hàng. Bạn đóng rồi mở lại nhé.') })
    }).catch(() => { if (active) setError('Không tải được cảnh báo. Bạn đóng rồi mở lại nhé.') })
    return () => { active = false }
  }, [id, showOrder])

  const receipt = detail?.receipt
  const reading = receipt?.reading
  const conversationId = receipt?.conversationId
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent showCloseButton={false} className="app-surface max-h-[85dvh] overflow-y-auto rounded-card shadow-overlay sm:max-w-xl">
    <DialogHeader><DialogTitle>Chi tiết cảnh báo</DialogTitle></DialogHeader>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {!detail && !error && <p role="status">Đang tải cảnh báo…</p>}
    {detail && <>
      <div className="flex flex-col gap-2 text-sm">
        <p className="m-0 text-base font-semibold">{detail.alert.title}</p>
        <div className="flex flex-wrap items-center gap-2"><RiskBadge level={detail.alert.level} /><span className="text-muted-foreground">{STATUS[detail.alert.status]} · phát hiện {dateTime(detail.alert.detectedAt)}</span></div>
      </div>
      <Section title="Lý do">
        <ul className="m-0 flex flex-col gap-1 pl-[18px]">{detail.alert.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
      </Section>
      {receipt && <Section title="Ảnh khách gửi">
        {receipt.imageUrl ? <MessageImage src={receipt.imageUrl} alt="Ảnh chuyển khoản khách gửi" /> : <p className="m-0 text-muted-foreground">Không tìm thấy ảnh.</p>}
        <p className="m-0 text-muted-foreground">Gửi lúc {dateTime(receipt.receivedAt)}</p>
        {reading && <>
          <dl className="m-0 flex flex-col gap-1.5">
            <Row label="Số tiền trên ảnh">{reading.amount === null ? 'Không đọc được' : <Money value={reading.amount} />}</Row>
            <Row label="Tài khoản nhận">{reading.receiverAccount ?? 'Không đọc được'}</Row>
            <Row label="Nội dung">{reading.note ?? 'Không đọc được'}</Row>
            <Row label="Thời gian">{reading.time?.replace('T', ' ') ?? 'Không đọc được'}</Row>
          </dl>
          <p className="m-0 text-xs text-muted-foreground">Nguồn: AI đọc từ ảnh, có thể sai. Chỉ ngân hàng xác nhận được tiền đã về.</p>
        </>}
      </Section>}
      {detail.alert.orderId && showOrder && <Section title="Đơn hàng">
        {orderError && <p role="alert" className="m-0 text-destructive">{orderError}</p>}
        {!order && !orderError && <p role="status" className="m-0">Đang tải đơn hàng…</p>}
        {order && <>
          <div className="flex flex-wrap items-center gap-2"><b>{order.paymentCode}</b><StatusBadge status={order.status} /><ReviewBadge level={order.riskLevel} /></div>
          <dl className="m-0 flex flex-col gap-1.5">
            <Row label="Khách hàng">{order.customerName}</Row>
            <Row label="Điện thoại">{order.shippingPhone || 'Chưa có'}</Row>
            <Row label="Địa chỉ">{order.shippingAddress || 'Chưa có'}</Row>
            <Row label="Đặt lúc">{dateTime(order.createdAt)}</Row>
            {order.items.map((item, index) => <Row key={index} label={index ? '' : 'Sản phẩm'}><span className="flex justify-between gap-3"><span>{item.name} × {item.quantity}</span><Money value={item.lineTotal} /></span></Row>)}
            <Row label="Phí giao hàng"><Money value={order.shippingFee} /></Row>
            <Row label="Tổng đơn"><b><Money value={order.total} /></b></Row>
            <Row label="Ngân hàng báo">{order.payments.length ? order.payments.map((payment) => <span key={payment.id} className="flex flex-wrap justify-between gap-3"><span>{payment.referenceCode || payment.gateway} · {dateTime(payment.transactionDate)}</span><Money value={payment.transferAmount} /></span>) : 'Chưa có giao dịch nào cho đơn này'}</Row>
          </dl>
        </>}
      </Section>}
    </>}
    <DialogFooter>
      <Button variant="outline" onClick={onClose}>Đóng</Button>
      {conversationId && <Button onClick={() => navigate(`/pages/messenger?c=${encodeURIComponent(conversationId)}`)}>Mở hội thoại</Button>}
    </DialogFooter>
  </DialogContent></Dialog>
}
