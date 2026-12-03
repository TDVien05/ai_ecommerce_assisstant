import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ChevronLeft, SendHorizontal } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { AgentStep, Block, BlockBody, CustomerAvatar } from '@/components/flowy'
import { MessageImage } from './MessageImage'
import { customerImage, previewText } from './messageImages'
import { OrderRequestStep } from './OrderRequestStep'
import { CareReportBlock } from './CareReportBlock'
import { DeleteConversationDialog } from './DeleteConversationDialog'
import { useIsOwner } from '@/features/auth/useIsOwner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { conversationsApi, type ChatLine, type Conversation, type CareReport, type DeliveryStatus, type MessengerUpdate, type OrderRequest } from '@/lib/conversations'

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
const FALLBACK_REFRESH_MS = 12_000
const PAGE_SIZE = 20
const MAX_LINES = 1000
type InboxItem = Conversation & { unread?: boolean }
type Timeline = { id: string; limit: number; hasMore: boolean; items: ChatLine[]; requests: OrderRequest[]; care: CareReport | null }
type DraftEdit = { conversationId: string; text: string }

function visibleAnchor(container: HTMLElement, retained: Set<string>) {
  const top = container.getBoundingClientRect().top
  for (const child of container.children) {
    const id = (child as HTMLElement).dataset.messageId
    if (id && retained.has(id) && child.getBoundingClientRect().bottom > top) {
      return { id, offset: child.getBoundingClientRect().top - top }
    }
  }
  return null
}

export function MessengerPage({ demo }: { demo: boolean }) {
  const inbox = conversationsApi
  const owner = useIsOwner()
  const [deleting, setDeleting] = useState<Conversation | null>(null)
  const [items, setItems] = useState<InboxItem[] | null>(null)
  // `?c=<id>` mở sẵn một hội thoại, ví dụ từ chi tiết cảnh báo.
  const [params] = useSearchParams()
  const linked = params.get('c')
  const [selected, setSelected] = useState<string | null>(linked)
  const [history, setHistory] = useState<Timeline | null>(null)
  const [edits, setEdits] = useState<Record<string, DraftEdit>>({})
  const [composers, setComposers] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [listError, setListError] = useState('')
  const [historyError, setHistoryError] = useState<{ id: string; message: string } | null>(null)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, setRevision] = useState(0)
  const [historyRevision, setHistoryRevision] = useState(0)
  const [limit, setLimit] = useState(PAGE_SIZE)
  const [newMessages, setNewMessages] = useState(false)
  const attempts = useRef(new Map<string, string>())
  const activeId = useRef<string | null>(linked)
  const loadedHistory = useRef<Timeline | null>(null)
  const timeline = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  const savedAnchor = useRef<ReturnType<typeof visibleAnchor>>(null)
  const current = items?.find((item) => item.id === selected)
  const lines = history?.id === selected ? history?.items : undefined
  const care = history?.id === selected ? history?.care : null
  const pendingRequests = history?.id === selected ? history?.requests.filter((request) => request.status === 'PENDING') ?? [] : []
  const reportedError = error || listError || (historyError?.id === selected ? historyError.message : '')
  const message = selected ? composers[selected] ?? '' : ''
  const newDraft = lines?.find((line) => line.status === 'DRAFT')
  const removedDrafts = lines ? Object.entries(edits).filter(([id, edit]) =>
    edit.conversationId === selected && !lines.some((line) => line.id === id && !['EXPIRED', 'REJECTED'].includes(line.status ?? '')),
  ) : []

  useEffect(() => {
    let poll: number | undefined
    let scheduled: number | undefined
    let reloadHistory = false
    function queueReload(conversationId?: string, change?: MessengerUpdate['change']) {
      if (document.visibilityState === 'hidden') return
      reloadHistory ||= !conversationId || (activeId.current === conversationId && change !== 'profile' && change !== 'pause')
      if (scheduled !== undefined) return
      scheduled = window.setTimeout(() => {
        setRevision((value) => value + 1)
        if (reloadHistory) setHistoryRevision((value) => value + 1)
        reloadHistory = false
        scheduled = undefined
      }, 80)
    }
    function reload() { queueReload() }
    // Hội thoại đã xóa không được giữ lại trong danh sách hay đang mở.
    function forget(id: string) {
      setItems((previous) => previous?.filter((item) => item.id !== id) ?? null)
      if (activeId.current !== id) return
      activeId.current = null
      loadedHistory.current = null
      setSelected(null)
    }
    function onUpdate(event: Event) {
      const update = (event as CustomEvent<MessengerUpdate>).detail
      if (update?.change === 'deleted') forget(update.conversationId)
      if (update?.conversationId) queueReload(update.conversationId, update.change)
    }
    function observeVisibility() {
      window.clearInterval(poll)
      window.clearTimeout(scheduled)
      scheduled = undefined
      reloadHistory = false
      if (document.visibilityState !== 'hidden') {
        reload()
        poll = window.setInterval(reload, FALLBACK_REFRESH_MS)
      }
    }
    if (document.visibilityState !== 'hidden') poll = window.setInterval(reload, FALLBACK_REFRESH_MS)
    document.addEventListener('visibilitychange', observeVisibility)
    window.addEventListener('flowy:conversations-changed', reload)
    window.addEventListener('flowy:messenger-update', onUpdate)
    return () => {
      window.clearInterval(poll)
      window.clearTimeout(scheduled)
      document.removeEventListener('visibilitychange', observeVisibility)
      window.removeEventListener('flowy:conversations-changed', reload)
      window.removeEventListener('flowy:messenger-update', onUpdate)
    }
  }, [])

  useEffect(() => {
    const request = new AbortController()
    inbox.list(request.signal, { refreshProfiles: revision === 0 && !demo }).then(({ items: next }) => {
      if (request.signal.aborted) return
      setListError('')
      const selectedId = activeId.current
      setItems((previous) => {
        const byId = new Map(previous?.map((item) => [item.id, item]))
        const updated = next.map((item) => {
          const prior = byId.get(item.id)
          return {
            ...item,
            unread: item.id !== selectedId && Boolean(prior?.unread || (
              previous && item.lastInboundId && item.lastInboundId !== prior?.lastInboundId
            )),
          }
        })
        const active = selectedId ? byId.get(selectedId) : undefined
        return active && !updated.some((item) => item.id === active.id) ? [...updated, { ...active, unread: false }] : updated
      })
    }).catch((err: unknown) => {
      if (!request.signal.aborted) setListError(err instanceof Error ? err.message : 'Không tải được hội thoại.')
    })
    return () => request.abort()
  }, [demo, inbox, revision])

  useEffect(() => {
    if (!selected) return
    const request = new AbortController()
    // A failed order lookup must not hide the conversation: keep what was last shown for it.
    const requests = inbox.orderRequests(selected, request.signal).then(({ items: found }) => found).catch(() => {
      if (!request.signal.aborted) setError('Không tải được đơn chờ xác nhận.')
      return loadedHistory.current?.id === selected ? loadedHistory.current.requests : []
    })
    Promise.all([inbox.messages(selected, request.signal, limit), requests]).then(([{ items: next, hasMore = false, care: report = null }, found]) => {
      if (request.signal.aborted || selected !== activeId.current) return
      setHistoryError(null)
      const previous = loadedHistory.current
      const pane = timeline.current
      if (previous?.id === selected && !pinned.current && pane) {
        savedAnchor.current = visibleAnchor(pane, new Set(next.map((line) => line.id)))
        const existing = new Set(previous.items.map((line) => line.id))
        // Tin cũ vừa tải thêm không phải tin mới.
        const oldest = previous.items.find((line) => line.status !== 'DRAFT')?.createdAt ?? ''
        if (next.some((line) => !existing.has(line.id) && line.createdAt >= oldest)) setNewMessages(true)
      } else {
        savedAnchor.current = null
      }
      const result = { id: selected, limit, hasMore, items: next, requests: found, care: report }
      loadedHistory.current = result
      setHistory(result)
    }).catch((err: unknown) => {
      if (!request.signal.aborted && selected === activeId.current) {
        setHistoryError({ id: selected, message: err instanceof Error ? err.message : 'Không tải được tin nhắn.' })
      }
    })
    return () => request.abort()
  }, [inbox, historyRevision, limit, selected])

  useLayoutEffect(() => {
    const pane = timeline.current
    if (!lines || !pane) return
    if (pinned.current) {
      pane.scrollTop = pane.scrollHeight
      return
    }
    const anchor = savedAnchor.current
    const match = anchor && Array.from(pane.children).find((child) => (child as HTMLElement).dataset.messageId === anchor.id)
    if (match) pane.scrollTop += match.getBoundingClientRect().top - pane.getBoundingClientRect().top - anchor.offset
  }, [lines])

  function refresh() {
    setError('')
    setListError('')
    setHistoryError(null)
    setRevision((value) => value + 1)
    setHistoryRevision((value) => value + 1)
  }

  function avatar(item: Conversation, className: string) {
    return <CustomerAvatar className={className} name={item.customerName} src={demo ? null : item.avatarUrl} version={item.avatarVersion} onImageError={() => {
      if (item.avatarVersion) void inbox.reportImageError(item.id, item.avatarVersion).catch(() => {})
    }} />
  }

  function select(id: string) {
    if (selected === id) return
    activeId.current = id
    pinned.current = true
    setNewMessages(false)
    setLimit(PAGE_SIZE)
    setSelected(id)
    setItems((previous) => previous?.map((item) => item.id === id ? { ...item, unread: false } : item) ?? null)
    setError('')
    setNotice('')
  }

  function clearEdit(id: string) {
    setEdits((previous) => {
      const next = { ...previous }
      delete next[id]
      return next
    })
  }

  function updateComposer(text: string) {
    if (selected) setComposers((previous) => ({ ...previous, [selected]: text }))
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
      setHistoryRevision((value) => value + 1)
      setBusy(false)
    }
  }

  /** Màn hẹp: rời hội thoại để về danh sách. */
  function back() {
    activeId.current = null
    loadedHistory.current = null
    setSelected(null)
    setError('')
    setNotice('')
  }

  async function remove(id: string) {
    await act(async () => {
      await inbox.remove(id)
      setItems((previous) => previous?.filter((item) => item.id !== id) ?? null)
      if (activeId.current === id) {
        activeId.current = null
        loadedHistory.current = null
        setSelected(null)
      }
      window.dispatchEvent(new Event('flowy:conversations-changed'))
    })
    setDeleting(null)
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
      setComposers((previous) => previous[selected] === message ? { ...previous, [selected]: '' } : previous)
    })
  }

  return (
    <div className="flex flex-col gap-4">
      {demo && <p className="m-0 text-sm text-muted-foreground">Dữ liệu hội thoại mẫu.</p>}
      {reportedError && <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="m-0 text-sm text-risk-high">{reportedError}</p>
        <Button variant="outline" disabled={busy} onClick={refresh}>Thử tải lại</Button>
      </div>}
      {!items && !listError && <p role="status">Đang tải hội thoại…</p>}
      {items?.length === 0 && <p className="text-muted-foreground">Chưa có hội thoại.</p>}
      {!!items?.length && (
        <div className="grid overflow-hidden border border-border min-[860px]:h-[72vh] min-[860px]:min-h-[480px] min-[860px]:grid-cols-[280px_minmax(0,1fr)] min-[860px]:grid-rows-[minmax(0,1fr)]">
          <div className={`min-w-0 flex-col gap-1 overflow-y-auto border-border p-2 min-[860px]:flex min-[860px]:border-r ${current ? 'hidden' : 'flex'}`} aria-label="Danh sách hội thoại">
            {items.map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={busy}
                onClick={() => select(item.id)}
                aria-pressed={selected === item.id}
                className="flex w-full shrink-0 items-center gap-3 rounded-control p-2 text-left hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-pressed:bg-brand-soft"
              >
                {avatar(item, 'size-12 rounded-full text-sm')}
                <span className="block min-w-0 flex-1">
                  <span className={`block break-words ${item.unread ? 'font-bold' : 'font-medium'}`}>{item.customerName}</span>
                  <span className={`flex items-baseline gap-1 text-xs ${item.unread ? 'font-semibold text-foreground' : 'text-muted-foreground'}`}>
                    <span className="min-w-0 truncate">{previewText(item.lastMessage) || 'Chưa có tin nhắn'}</span>
                    <span aria-hidden="true">·</span>
                    <time className="shrink-0" dateTime={item.updatedAt}>{time(item.updatedAt)}</time>
                  </span>
                  {(item.unread || !!item.pendingDrafts || !!item.pendingOrders || !!item.careReports) && <span className="mt-1 flex flex-wrap gap-1">
                    {item.unread && <Badge variant="outline">Tin chưa xem</Badge>}
                    {!!item.pendingDrafts && <Badge variant="outline">{item.pendingDrafts} nháp chờ duyệt</Badge>}
                    {!!item.pendingOrders && <Badge variant="outline">{item.pendingOrders} đơn chờ xác nhận</Badge>}
                    {!!item.careReports && <Badge variant="outline">Báo cáo chăm sóc</Badge>}
                  </span>}
                </span>
              </button>
            ))}
          </div>
          <section className={`h-[calc(100dvh-12rem)] min-h-[360px] min-w-0 flex-col min-[860px]:flex min-[860px]:h-auto min-[860px]:min-h-0 ${current ? 'flex' : 'hidden'}`} aria-label="Nội dung hội thoại">
            {current ? (
              <>
                <div className="flex flex-wrap items-center gap-2 border-b border-border px-2 py-1.5 min-[860px]:gap-3 min-[860px]:px-4 min-[860px]:py-2.5">
                  <Button variant="ghost" size="icon" className="min-[860px]:hidden" aria-label="Về danh sách hội thoại" disabled={busy} onClick={back}><ChevronLeft /></Button>
                  {avatar(current, 'size-10 rounded-full')}
                  <div className="min-w-0 flex-1">
                    <b className="block break-words">{current.customerName}</b>
                    <span className="block text-xs text-muted-foreground">{current.aiPaused ? 'AI đang tắt' : 'AI đang bật'}{current.careEnabled && ' · Chăm sóc sau đơn đang bật'}</span>
                  </div>
                  {/* Màn hẹp: các nút nằm một hàng, vuốt ngang để xem hết, chừa chỗ cho tin nhắn. */}
                  <div className="flex gap-2 overflow-x-auto max-[859px]:w-full">
                  <Button
                    variant="outline"
                    disabled={busy}
                    onClick={() => void act(() => inbox.update(current.id, { aiPaused: !current.aiPaused }))}
                  >
                    {current.aiPaused ? 'Bật AI cho hội thoại này' : 'Tắt AI cho hội thoại này'}
                  </Button>
                  {owner && <>
                    <Button
                      variant="outline"
                      disabled={busy}
                      aria-pressed={Boolean(current.careEnabled)}
                      onClick={() => void act(async () => {
                        await inbox.update(current.id, { careEnabled: !current.careEnabled })
                        setNotice(current.careEnabled
                          ? 'Đã tắt chăm sóc. Câu hỏi thăm chưa gửi được hủy.'
                          : 'Đã bật. Khi đơn của khách này chuyển sang hoàn tất, mình hỏi thăm và báo lại cho bạn.')
                      })}
                    >
                      {current.careEnabled ? 'Tắt chăm sóc khách hàng' : 'Bật chăm sóc khách hàng'}
                    </Button>
                    <Button variant="ghost" disabled={busy} onClick={() => setDeleting(current)}>Xóa hội thoại</Button>
                  </>}
                  </div>
                </div>
                {care && <CareReportBlock
                  report={care}
                  disabled={busy}
                  onSeen={owner ? () => void act(() => inbox.markCareSeen(current.id)) : undefined}
                />}
                <div
                  ref={timeline}
                  role="region"
                  aria-label="Tin nhắn"
                  tabIndex={0}
                  className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-4 py-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                  onScroll={(event) => {
                    const pane = event.currentTarget
                    pinned.current = pane.scrollHeight - pane.scrollTop - pane.clientHeight <= 32
                    if (pinned.current) setNewMessages(false)
                  }}
                >
                  {!lines && historyError?.id !== selected && <p role="status">Đang tải tin nhắn…</p>}
                  {lines?.length === 0 && <p className="text-muted-foreground">Chưa có tin nhắn.</p>}
                  {!!lines && history?.hasMore && history.limit < MAX_LINES && <Button
                    variant="outline"
                    className="shrink-0 self-center first:mt-auto"
                    disabled={history.limit < limit && historyError?.id !== selected}
                    onClick={() => {
                      setHistoryError(null)
                      setLimit(Math.min(history.limit + PAGE_SIZE, MAX_LINES))
                      setHistoryRevision((value) => value + 1)
                    }}
                  >Xem tin cũ hơn</Button>}
                  {lines?.map((line, index) => {
                    const incoming = line.role === 'user'
                    const startsGroup = lines[index - 1]?.role !== line.role
                    const endsGroup = lines[index + 1]?.role !== line.role
                    const sender = incoming ? 'Khách' : line.source === 'order' ? 'Đơn hàng' : line.source === 'care' ? 'Chăm sóc khách' : ['bot', 'bot_auto'].includes(line.source ?? '') ? 'AI' : 'Cửa hàng'
                    return <div key={line.id} data-message-id={line.id} className={`shrink-0 first:mt-auto ${startsGroup ? 'pt-2' : ''}`}>
                    {line.status === 'DRAFT' && !demo ? (
                      <AgentStep
                        title="Bản nháp trả lời khách"
                        state="waiting"
                        steps={[]}
                        canUndo={false}
                        actionsDisabled={busy}
                        approveLabel="Duyệt và gửi"
                        skipLabel="Từ chối"
                        onApprove={() => {
                          const content = (edits[line.id]?.text ?? line.content).trim()
                          if (!content) { setError('Nhập nội dung bản nháp trước khi gửi.'); return }
                          void act(async () => {
                            const { draft } = await inbox.approve(line.id, content)
                            if (['APPROVED', 'SENDING', 'SENT', 'FAILED', 'UNKNOWN'].includes(draft.status)) clearEdit(line.id)
                          })
                        }}
                        onSkip={() => void act(async () => {
                          const { draft } = await inbox.reject(line.id)
                          if (draft.status === 'REJECTED') clearEdit(line.id)
                        })}
                        extra={<>
                          {line.failureMessage && <p className="m-0 text-sm text-muted-foreground">{line.failureMessage}</p>}
                          <label className="flex flex-col gap-2 text-sm">
                            Nội dung nháp
                            <textarea
                              className="min-h-24 rounded-sm border border-input bg-background p-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                              maxLength={2000}
                              value={edits[line.id]?.text ?? line.content}
                              disabled={busy}
                              onChange={(event) => {
                                const text = event.target.value
                                if (text === line.content) clearEdit(line.id)
                                else setEdits((previous) => ({ ...previous, [line.id]: { conversationId: current.id, text } }))
                              }}
                            />
                          </label>
                        </>}
                      />
                    ) : (
                      <div className={`flex items-start gap-2 ${incoming ? '' : 'justify-end'}`}>
                        {incoming && (endsGroup ? avatar(current, 'size-7 rounded-full text-[10px]') : <span className="w-7 shrink-0" />)}
                        <div className={`flex max-w-[75%] min-w-0 flex-col gap-1 ${incoming ? 'items-start' : 'items-end'}`}>
                          {customerImage(line.content)
                            ? <MessageImage src={customerImage(line.content)!} alt={incoming ? 'Ảnh khách gửi' : 'Ảnh đã gửi'} />
                            : <p className={`m-0 max-w-full rounded-card px-3.5 py-2 whitespace-pre-wrap break-words ${incoming ? 'bg-muted text-foreground' : 'bg-primary text-primary-foreground'}`}>{line.content}</p>}
                          {line.imageUrl && <MessageImage src={line.imageUrl} alt="Ảnh kèm tin nhắn" />}
                          <div className={`flex flex-wrap items-center gap-x-1.5 px-1 text-xs text-muted-foreground ${incoming ? '' : 'justify-end'}`}>
                            <span className={incoming ? 'sr-only' : 'font-medium'}>{sender}</span>
                            <time dateTime={line.createdAt}>{time(line.createdAt)}</time>
                            {line.status && <><span aria-hidden="true">·</span><span className={line.status === 'FAILED' ? 'text-risk-high' : undefined}>{line.source === 'bot_auto' && line.status === 'SENT' ? 'Đã tự gửi' : statusLabels[line.status]}</span></>}
                          </div>
                          {line.failureMessage && <p className="m-0 px-1 text-sm text-muted-foreground">{line.failureMessage}</p>}
                          {line.status === 'UNKNOWN' && <p className="m-0 px-1 text-sm text-muted-foreground">Kiểm tra cuộc trò chuyện trên Facebook trước khi gửi lại.</p>}
                          {line.canRetry && !demo && <Button variant="outline" disabled={busy} onClick={() => void act(() => inbox.retry(line.id))}>Thử gửi lại</Button>}
                          {line.status === 'APPROVED' && !demo && <Button variant="outline" disabled={busy} onClick={() => void act(() => inbox.approve(line.id))}>Tiếp tục gửi</Button>}
                        </div>
                      </div>
                    )}
                  </div>
                  })}
                  {!demo && pendingRequests.map((request) => <div key={request.id} className="shrink-0 pt-2">
                    <OrderRequestStep
                      request={request}
                      disabled={busy}
                      onApprove={() => void act(async () => {
                        const { request: ordered, deliveries } = await inbox.approveOrder(request.id)
                        setNotice(deliveries.length === 2 && deliveries.every((delivery) => delivery.status === 'SENT')
                          ? `Đã tạo đơn ${ordered.paymentCode} và gửi mã QR cho khách.`
                          : `Đã tạo đơn ${ordered.paymentCode}. Có tin thanh toán chưa gửi xong, bạn kiểm tra trong hội thoại.`)
                      })}
                      onReject={() => void act(async () => {
                        await inbox.rejectOrder(request.id)
                        setNotice('Đã từ chối đơn. Khách không nhận tin nào.')
                      })}
                    />
                  </div>)}
                </div>
                {newMessages && <Button variant="outline" className="mb-2 self-center" onClick={() => {
                  const pane = timeline.current
                  pinned.current = true
                  setNewMessages(false)
                  if (pane) pane.scrollTop = pane.scrollHeight
                }}>Tin mới</Button>}
                {removedDrafts.map(([id, edit]) => <Block key={id} className="mx-4 mb-3 max-h-60 shrink-0 overflow-y-auto">
                  <BlockBody>
                    <p role="status" className="m-0 text-sm">Bản nháp đang sửa đã được thay hoặc không còn chờ duyệt. Nội dung của bạn được giữ bên dưới.</p>
                    <textarea aria-label="Nội dung nháp đã giữ" className="w-full rounded-sm border border-input bg-background p-3 text-sm" value={edit.text} readOnly />
                    <div className="flex flex-wrap gap-2">
                      {newDraft && !edits[newDraft.id] && <Button variant="outline" disabled={busy} onClick={() => {
                        clearEdit(id)
                        setEdits((previous) => ({ ...previous, [newDraft.id]: edit }))
                      }}>Dùng trong nháp mới</Button>}
                      {!message && <Button variant="outline" disabled={busy} onClick={() => {
                        updateComposer(edit.text)
                        clearEdit(id)
                      }}>Dùng làm tin mới</Button>}
                      <Button variant="ghost" disabled={busy} onClick={() => clearEdit(id)}>Bỏ nội dung đã giữ</Button>
                    </div>
                  </BlockBody>
                </Block>)}
                <form className="flex items-center gap-2 border-t border-border px-4 py-3" onSubmit={send}>
                  <Input
                    className="h-10 min-w-0 flex-1 rounded-full bg-muted px-4"
                    aria-label="Tin nhắn gửi khách"
                    value={message}
                    maxLength={2000}
                    onChange={(event) => updateComposer(event.target.value)}
                    placeholder="Nhập tin nhắn"
                  />
                  <Button type="submit" size="icon" className="size-10 rounded-full" aria-label="Gửi tin" disabled={busy || !message.trim()}>
                    <SendHorizontal />
                  </Button>
                </form>
                {notice && <p role="status" className="m-0 px-4 pb-2 text-sm text-muted-foreground">{notice}</p>}
              </>
            ) : <p className="m-auto p-4 text-muted-foreground">Chọn hội thoại để xem tin nhắn.</p>}
          </section>
        </div>
      )}
      {deleting && <DeleteConversationDialog
        conversation={deleting}
        disabled={busy}
        onClose={() => setDeleting(null)}
        onDelete={() => void remove(deleting.id)}
      />}
    </div>
  )
}
