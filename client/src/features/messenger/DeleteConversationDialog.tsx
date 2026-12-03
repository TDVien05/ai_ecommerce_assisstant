import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import type { Conversation } from '@/lib/conversations'

export function DeleteConversationDialog({ conversation, disabled, onClose, onDelete }: {
  conversation: Conversation
  disabled: boolean
  onClose: () => void
  onDelete: () => void
}) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Xóa hội thoại với {conversation.customerName}</DialogTitle>
          <DialogDescription>
            Tin nhắn, bản nháp và đơn chờ xác nhận của hội thoại này bị xóa khỏi hệ thống và không khôi phục được, kể cả ảnh chuyển khoản dùng làm bằng chứng trong cảnh báo. Đơn hàng, khách hàng và sổ thu chi được giữ. Tin trên Facebook vẫn còn, và hội thoại xuất hiện lại khi khách nhắn tin mới.
          </DialogDescription>
        </DialogHeader>
        {!!conversation.pendingOrders && <p className="m-0 text-sm text-risk-high">Còn {conversation.pendingOrders} đơn chờ bạn xác nhận trong hội thoại này.</p>}
        <DialogFooter>
          <Button variant="outline" disabled={disabled} onClick={onClose}>Giữ lại</Button>
          <Button variant="destructive" disabled={disabled} onClick={onDelete}>Xóa hội thoại</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
