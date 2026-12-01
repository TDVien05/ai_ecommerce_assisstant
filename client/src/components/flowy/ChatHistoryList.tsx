import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

export type ChatHistoryItem = {
  id: string
  title: string
  /** Thời điểm hoạt động gần nhất, dạng ISO. */
  updatedAt: string
}

const SHOWN = 8

/** Giờ nếu là hôm nay, ngày nếu cũ hơn. */
function when(iso: string) {
  const date = new Date(iso)
  const today = date.toDateString() === new Date().toDateString()
  return new Intl.DateTimeFormat('vi-VN', today ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } : { day: '2-digit', month: '2-digit' }).format(date)
}

/** Lịch sử các phiên chat trung tâm trong sidebar. Phiên mới nhất ở trên, danh sách đã được sắp sẵn. */
export function ChatHistoryList({
  sessions,
  activeId,
  onSelect,
  onDelete,
}: {
  sessions: ChatHistoryItem[]
  activeId?: string
  onSelect: (id: string) => void
  /** Bỏ trống thì không có nút xóa. Ném lỗi để hộp thoại giữ nguyên và hiện lý do. */
  onDelete?: (id: string) => Promise<void>
}) {
  const [expanded, setExpanded] = useState(false)
  const [target, setTarget] = useState<ChatHistoryItem | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hidden = sessions.length - SHOWN
  // Phiên đang mở luôn phải nhìn thấy được.
  const all = expanded || sessions.findIndex((session) => session.id === activeId) >= SHOWN

  async function remove() {
    if (!target || !onDelete) return
    setBusy(true)
    setError('')
    try {
      await onDelete(target.id)
      setTarget(null)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Chưa xóa được phiên chat. Bạn thử lại nhé.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-px">
      <ul className="m-0 flex list-none flex-col gap-px p-0">
        {(all ? sessions : sessions.slice(0, SHOWN)).map((session) => {
          const on = session.id === activeId
          return (
            <li key={session.id} className={cn('flex items-center rounded-sm', on ? 'bg-sidebar-primary text-sidebar-primary-foreground' : 'hover:bg-sidebar-accent')}>
              <button
                type="button"
                onClick={() => onSelect(session.id)}
                aria-current={on ? 'page' : undefined}
                className="grid h-[34px] min-w-0 flex-1 cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-2 text-left"
              >
                <span className="truncate">{session.title}</span>
                <span className={cn('text-[11px]', on ? 'opacity-70' : 'text-muted-foreground')}>{when(session.updatedAt)}</span>
              </button>
              {onDelete && (
                <Button variant="ghost" size="icon-sm" aria-label={`Xóa phiên “${session.title}” khỏi lịch sử`} onClick={() => { setError(''); setTarget(session) }}>
                  <Trash2 strokeWidth={1.75} />
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      {hidden > 0 && !(all && !expanded) && (
        <button type="button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} className="cursor-pointer rounded-sm px-2 py-1 text-left text-xs text-muted-foreground hover:bg-sidebar-accent">
          {expanded ? 'Thu gọn' : `Xem thêm ${hidden} phiên`}
        </button>
      )}
      <Dialog open={target !== null} onOpenChange={(open) => { if (!open && !busy) setTarget(null) }}>
        <DialogContent className="app-surface rounded-card" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>Xóa phiên chat khỏi lịch sử?</DialogTitle>
            <DialogDescription>
              “{target?.title}” sẽ không mở lại được. Đề xuất chưa duyệt trong phiên sẽ bị bỏ. Thay đổi đã duyệt vẫn giữ nguyên, nhưng bạn không còn hoàn tác chúng từ phiên này được.
            </DialogDescription>
          </DialogHeader>
          {error && <p role="alert" className="m-0 text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setTarget(null)}>Giữ lại</Button>
            <Button variant="destructive" disabled={busy} onClick={() => void remove()}>Xóa phiên</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
