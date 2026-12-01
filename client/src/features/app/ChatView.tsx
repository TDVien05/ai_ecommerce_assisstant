import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { AssistantMessage, ChatFeed, ChatFooter, Composer, DayDivider, ThreadScope, UserMessage } from '@/components/flowy'
import { ai, type ConversationId, type Message, type ProactiveNoticeBlock, type SendResult } from '@/lib/ai'
import { ApiError } from '@/lib/api'
import { BlockView } from './BlockView'

type ChatViewProps = {
  conversationId: ConversationId
  messages: Message[]
  notices?: ProactiveNoticeBlock[]
  typing: boolean
  connected: boolean
  /** Dòng phạm vi, chỉ có trong luồng việc. Không có nghĩa là phiên chat trung tâm. */
  scope?: string
  /** Lúc phiên bắt đầu (ISO). Bỏ trống với phiên mới. */
  startedAt?: string
  onSent: (result: SendResult) => void
  onOpenThread: (id: string) => void
}

function dayLabel(startedAt?: string) {
  const now = new Date()
  const day = startedAt ? new Date(startedAt) : now
  const date = `${day.getDate()}/${day.getMonth() + 1}`
  return day.toDateString() === now.toDateString() ? `Hôm nay, ${date}` : `Bắt đầu ${date}`
}

/** Khung chat của một phiên chat trung tâm hoặc một luồng việc. */
export function ChatView({ conversationId, messages, notices, typing, connected, scope, startedAt, onSent, onOpenThread }: ChatViewProps) {
  const hub = scope === undefined
  const endRef = useRef<HTMLDivElement>(null)
  const [pending, setPending] = useState<{ lastAssistantId: string | undefined } | null>(null)
  const lastAssistantId = [...messages].reverse().find((message) => message.role === 'assistant')?.id
  const waiting = pending !== null && pending.lastAssistantId === lastAssistantId

  // Phiên đã có tin thì mở ở tin mới nhất. Phiên mới đứng ở đầu, nơi ghim thông báo.
  useEffect(() => {
    if (messages.length || typing) endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages.length, typing])

  useEffect(() => {
    if (hub && connected) void ai.refreshProactive().catch(() => {})
  }, [hub, connected])

  return (
    <>
      <h1 className="sr-only">{hub ? 'Chat trung tâm' : 'Luồng việc'}</h1>
      <ChatFeed>
        {!connected && <p role="status" className="m-0 border border-border p-3 text-muted-foreground">Mất kết nối chat. Mình đang thử kết nối lại.</p>}
        {scope ? <ThreadScope>{scope}</ThreadScope> : <DayDivider>{dayLabel(startedAt)}</DayDivider>}
        {hub && notices && notices.length > 0 && (
          <section aria-label="Thông báo chủ động" className="flex flex-col gap-3">
            {notices.map((notice) => <BlockView key={notice.noticeId} block={notice} onOpenThread={onOpenThread} />)}
          </section>
        )}
        {messages.map((m) =>
          m.role === 'user' ? (
            <UserMessage key={m.id} files={m.files}>
              {m.text}
            </UserMessage>
          ) : (
            <AssistantMessage key={m.id}>
              {m.blocks.map((block, i) => (
                <BlockView key={i} block={block} onOpenThread={onOpenThread} />
              ))}
            </AssistantMessage>
          ),
        )}
        {typing && <AssistantMessage live />}
        <div ref={endRef} />
      </ChatFeed>
      <ChatFooter>
        {/* key: mỗi hội thoại có bản nháp riêng */}
        <Composer
          key={conversationId}
          disabled={!connected || typing || waiting}
          placeholder={hub ? undefined : 'Nhắn trong luồng này...'}
          suggestions={hub ? ['Lãi tuần này?', 'Đơn nào chưa thanh toán?', 'Nhập sao kê'] : undefined}
          onSubmit={async (text, files) => {
            setPending({ lastAssistantId })
            try {
              const attachments = await Promise.all(files.map((f) => ai.upload(f)))
              onSent(await ai.send({ conversationId, text, attachments }))
              return true
            } catch (error) {
              setPending(null)
              toast.error(error instanceof ApiError && error.code === 'ASSISTANT_BUSY' ? 'Hội thoại đang trả lời. Bạn chờ một chút rồi gửi lại nhé.' : error instanceof Error ? error.message : 'Không gửi được. Bạn thử lại nhé.')
              return false
            }
          }}
        />
      </ChatFooter>
    </>
  )
}
