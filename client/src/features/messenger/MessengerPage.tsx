import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { AgentStep, Block, BlockBody, BlockHeader, CustomerAvatar } from '@/components/flowy'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { conversationsApi, type ChatLine, type Conversation, type DeliveryStatus } from '@/lib/conversations'

const statusLabels: Record<DeliveryStatus, string> = {
  DRAFT: 'Chờ duyệt',
  APPROVED: 'Đã duyệt',
  SENDING: 'Đang gửi',
  SENT: 'Đã gửi',
  FAILED: 'Gửi lỗi',
  UNKNOWN: 'Không rõ kết quả',
  REJECTED: 'Đã từ chối',
  EXPIRED: 'Đã quá 24 giờ',
}
const dateTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
})
const time = (value: string) => dateTime.format(new Date(value))

export function MessengerPage({ demo }: { demo: boolean }) {
  const inbox = conversationsApi
  const [items, setItems] = useState<Conversation[] | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [history, setHistory] = useState<{ id: string; items: ChatLine[] } | null>(null)
  const [edits, setEdits] = useState<Record<string, string>>({})
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const attempts = useRef(new Map<string, string>())
  const current = items?.find((item) => item.id === selected)
  const lines = history?.id === selected ? history?.items : undefined

  useEffect(() => {
    function refresh() { setRevision((value) => value + 1) }
    window.addEventListener('flowy:conversations-changed', refresh)
    return () => window.removeEventListener('flowy:conversations-changed', refresh)
  }, [])

  useEffect(() => {
    const request = new AbortController()
    inbox.list(request.signal, { refreshProfiles: revision === 0 && !demo }).then(({ items: next }) => {
      if (!request.signal.aborted) setItems(next)
    }).catch((err: unknown) => {
      if (!request.signal.aborted) setError(err instanceof Error ? err.message : 'Không tải được hội thoại.')
    })
    return () => request.abort()
  }, [demo, inbox, revision])

  useEffect(() => {
    if (!selected) return
    const request = new AbortController()
    inbox.messages(selected, request.signal).then(({ items: next }) => {
      if (!request.signal.aborted) setHistory({ id: selected, items: next })
    }).catch((err: unknown) => {
      if (!request.signal.aborted) setError(err instanceof Error ? err.message : 'Không tải được tin nhắn.')
    })
    return () => request.abort()
  }, [inbox, revision, selected])

  function refresh() {
    setError('')
    setRevision((value) => value + 1)
  }

  function avatar(item: Conversation) {
    return <CustomerAvatar name={item.customerName} src={demo ? null : item.avatarUrl} version={item.avatarVersion} onImageError={() => {
      if (item.avatarVersion) void inbox.reportImageError(item.id, item.avatarVersion).catch(() => {})
    }} />
  }

  function select(id: string) {
    if (selected === id) return
    setSelected(id)
    setMessage('')
    setEdits({})
    setError('')
    setNotice('')
  }

  async function act(action: () => Promise<unknown>) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thực hiện được thao tác.')
    } finally {
      setRevision((value) => value + 1)
      setBusy(false)
    }
  }

  async function send(event: FormEvent) {
    event.preventDefault()
    const content = message.trim()
    if (!selected || !content) return
    if (demo) {
      setNotice('Bản thử không gửi tin đến khách.')
      return
    }
    await act(async () => {
      const key = JSON.stringify([selected, content])
      const requestId = attempts.current.get(key) ?? crypto.randomUUID()
      attempts.current.set(key, requestId)
      await inbox.send(selected, { content, requestId })
      attempts.current.delete(key)
      setMessage('')
    })
  }

  return (
    <div className="flex flex-col gap-4">
      {demo && <p className="m-0 text-sm text-muted-foreground">Dữ liệu hội thoại mẫu.</p>}
      <div><Button variant="outline" disabled={busy} onClick={refresh}>Tải lại hội thoại</Button></div>
      {error && <p role="alert" className="m-0 text-sm text-risk-high">{error}</p>}
      {!items && !error && <p role="status">Đang tải hội thoại…</p>}
      {items?.length === 0 && <p className="text-muted-foreground">Chưa có hội thoại.</p>}
      {!!items?.length && (
        <div className="grid gap-4 min-[860px]:grid-cols-[220px_minmax(0,1fr)]">
          <div className="flex min-w-0 flex-col gap-2" aria-label="Danh sách hội thoại">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={busy}
                onClick={() => select(item.id)}
                aria-pressed={selected === item.id}
                className="rounded-sm border border-border p-3 text-left hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:bg-muted"
              >
                <span className="flex min-w-0 items-center gap-2">
                  {avatar(item)}
                  <b className="min-w-0 break-words">{item.customerName}</b>
                </span>
                <span className="block truncate text-xs text-muted-foreground">{item.lastMessage || 'Chưa có tin nhắn'}</span>
                <time className="text-xs text-muted-foreground" dateTime={item.updatedAt}>{time(item.updatedAt)}</time>
                {!!item.pendingDrafts && <Badge className="ml-2" variant="outline">{item.pendingDrafts} nháp chờ duyệt</Badge>}
              </button>
            ))}
          </div>
          <section className="min-w-0 border border-border p-4" aria-label="Nội dung hội thoại">
            {current ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  {avatar(current)}
                  <b className="break-words">{current.customerName}</b>
                  <span className="text-sm text-muted-foreground">{current.aiPaused ? 'AI đang tắt' : 'AI đang bật'}</span>
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void act(() => inbox.update(current.id, { aiPaused: !current.aiPaused }))}
                  >
                    {current.aiPaused ? 'Bật AI cho hội thoại này' : 'Tắt AI cho hội thoại này'}
                  </Button>
                </div>
                <div className="my-4 flex min-h-32 flex-col gap-2">
                  {!lines && <p role="status">Đang tải tin nhắn…</p>}
                  {lines?.length === 0 && <p className="text-muted-foreground">Chưa có tin nhắn.</p>}
                  {lines?.map((line) => line.status === 'DRAFT' && !demo ? (
                    <AgentStep
                      key={line.id}
                      title="Bản nháp trả lời khách"
                      state="waiting"
                      steps={[]}
                      canUndo={false}
                      actionsDisabled={busy}
                      approveLabel="Duyệt và gửi"
                      skipLabel="Từ chối"
                      onApprove={() => {
                        const content = (edits[line.id] ?? line.content).trim()
                        if (!content) { setError('Nhập nội dung bản nháp trước khi gửi.'); return }
                        void act(() => inbox.approve(line.id, content))
                      }}
                      onSkip={() => void act(() => inbox.reject(line.id))}
                      extra={
                        <label className="flex flex-col gap-2 text-sm">
                          Nội dung nháp
                          <textarea
                            className="min-h-24 rounded-sm border border-input bg-background p-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                            maxLength={2000}
                            value={edits[line.id] ?? line.content}
                            disabled={busy}
                            onChange={(event) => setEdits((previous) => ({ ...previous, [line.id]: event.target.value }))}
                          />
                        </label>
                      }
                    />
                  ) : (
                    <Block key={line.id}>
                      <BlockHeader className="flex-wrap">
                        <span className="text-sm font-medium">{line.role === 'user' ? 'Khách' : ['bot', 'bot_auto'].includes(line.source ?? '') ? 'AI' : 'Cửa hàng'}</span>
                        <time className="text-xs text-muted-foreground" dateTime={line.createdAt}>{time(line.createdAt)}</time>
                        {line.status && <Badge variant="outline">{line.source === 'bot_auto' && line.status === 'SENT' ? 'Đã tự gửi' : statusLabels[line.status]}</Badge>}
                      </BlockHeader>
                      <BlockBody>
                        <p className="m-0 whitespace-pre-wrap break-words">{line.content}</p>
                        {line.failureMessage && <p className="m-0 text-sm text-muted-foreground">{line.failureMessage}</p>}
                        {line.status === 'UNKNOWN' && <p className="m-0 text-sm text-muted-foreground">Kiểm tra cuộc trò chuyện trên Facebook trước khi gửi lại.</p>}
                        {line.canRetry && !demo && <Button variant="outline" disabled={busy} onClick={() => void act(() => inbox.retry(line.id))}>Thử gửi lại</Button>}
                        {line.status === 'APPROVED' && !demo && <Button variant="outline" disabled={busy} onClick={() => void act(() => inbox.approve(line.id))}>Tiếp tục gửi</Button>}
                      </BlockBody>
                    </Block>
                  ))}
                </div>
                <form className="flex flex-wrap items-center gap-2" onSubmit={send}>
                  <Input
                    className="min-w-0 flex-1"
                    aria-label="Tin nhắn gửi khách"
                    value={message}
                    maxLength={2000}
                    onChange={(event) => setMessage(event.target.value)}
                    placeholder="Nhập tin nhắn"
                  />
                  <Button type="submit" disabled={busy || !message.trim()}>Gửi tin</Button>
                </form>
                {notice && <p role="status" className="mt-2 text-sm text-muted-foreground">{notice}</p>}
              </>
            ) : <p className="text-muted-foreground">Chọn hội thoại để xem tin nhắn.</p>}
          </section>
        </div>
      )}
    </div>
  )
}
