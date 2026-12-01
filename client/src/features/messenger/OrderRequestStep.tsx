import { AgentStep, Money, ResultCard } from '@/components/flowy'
import type { OrderRequest } from '@/lib/conversations'

const time = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
})

type OrderRequestStepProps = {
  request: OrderRequest
  disabled: boolean
  onApprove: () => void
  onReject: () => void
}

/** Đơn khách đã đồng ý, chờ chủ shop xác nhận. Số liệu lấy nguyên từ máy chủ. */
export function OrderRequestStep({ request, disabled, onApprove, onReject }: OrderRequestStepProps) {
  return <AgentStep
    title="Tạo đơn cho khách"
    state="waiting"
    steps={[]}
    canUndo={false}
    actionsDisabled={disabled}
    approveLabel="Duyệt và tạo đơn"
    skipLabel="Từ chối"
    onApprove={onApprove}
    onSkip={onReject}
    extra={<div className="flex flex-col gap-2 text-sm">
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {request.items.map((item, index) => <li key={index} className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="min-w-0 break-words">
            {item.quantity} × {item.name}
            {[item.size && `size ${item.size}`, item.color && `màu ${item.color}`].filter(Boolean).map((option) => ` · ${option}`)}
          </span>
          <span className="text-muted-foreground">Đơn giá <Money value={item.unitPrice} /></span>
        </li>)}
      </ul>
      <p className="m-0 break-words">
        Người nhận: {request.recipientName}, {request.recipientPhone}<br />
        Địa chỉ: {request.recipientAddress}, {request.province}
      </p>
      <ResultCard
        metrics={[
          { label: 'Tiền hàng', value: request.subtotal },
          { label: 'Phí giao hàng giả lập', value: request.shippingFee },
          { label: 'Tổng cộng', value: request.total },
        ]}
        how={[
          { label: 'Tiền hàng theo giá sản phẩm', value: request.subtotal },
          { label: `Phí giả lập vùng ${request.shippingZone}`, value: request.shippingFee },
          { label: 'Tổng đơn', value: request.total, total: true },
        ]}
        source={`máy chủ theo giá lúc khách đặt; phí tính theo vùng và số món (công thức ${request.shippingFeeVersion}), là số liệu giả lập của dự án, không phải bảng giá của GHN hay đơn vị vận chuyển nào`}
        updatedAt={time.format(new Date(request.createdAt))}
      />
      <p className="m-0 text-muted-foreground">Khi duyệt, máy chủ kiểm lại giá và tồn kho, tạo đơn rồi gửi khách tin chuyển khoản và mã QR. Từ chối thì khách không nhận tin nào.</p>
    </div>}
  />
}
