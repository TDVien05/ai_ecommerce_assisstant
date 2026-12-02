// Hợp đồng giữa giao diện và AI. Giao diện chỉ phụ thuộc file này.
// Mọi kiểu đều là JSON thuần để server trả được y hệt. Xem docs/AI_AGENT.md#giao-diện-chủ-shop
import type { MessengerUpdate } from '@/lib/conversations/types'

export type ConversationId = string
export type AssistantMemory = {
  id: string
  content: string
  source: 'owner' | 'ai_proposed'
  createdAt: string
  updatedAt: string
}
/** Phiên chat trung tâm mới, chưa lưu. Gửi tin vào đây thì máy chủ tạo phiên và trả id. */
export const HUB: ConversationId = 'hub'
/** Nơi chứa nhắc nhở cảnh báo; chúng được ghim ở mọi phiên chat trung tâm. */
export const ALERTS: ConversationId = 'alerts'

export type Session = {
  id: ConversationId
  /** Lấy từ câu hỏi đầu tiên của phiên. */
  title: string
  createdAt: string
  updatedAt: string
}

export type ThreadStatus = 'alert' | 'waiting' | 'running' | 'done'
export type RiskLevel = 'low' | 'mid' | 'high'
export type StepStatus = 'done' | 'running' | 'needs' | 'failed' | 'skipped'
export type RunState = 'working' | 'waiting' | 'done' | 'undone' | 'failed'

export type Thread = {
  id: ConversationId
  /** Việc + đối tượng: "Kiểm tra đơn #1042" */
  title: string
  status: ThreadStatus
  /** "21:40" */
  updatedAt: string
  /** Một câu nói luồng này làm đúng việc gì. */
  scope: string
}

export type Question = {
  id: string
  label: string
  options: string[]
  value?: string
}

export type Metric = {
  label: string
  /** Số nguyên VND, lấy từ server. */
  value: number
  unit?: 'count'
  delta?: string
  tone?: 'good' | 'bad' | 'neutral'
}

type PageTarget = { page: 'ledger' | 'orders' | 'reports' | 'fraud' | 'messenger' | 'sources' | 'settings'; filters: Record<string, string> }
type ResultBlock = {
  type: 'resultCard'
  metrics: Metric[]
  details?: Pick<Metric, 'label' | 'value'>[]
  source: string
  updatedAt: string
  how?: { label: string; value: number; total?: boolean; unit?: 'count' }[]
}

export type ProactiveNoticeBlock = {
  type: 'proactiveNotice'
  noticeId: string
  headline: string
  detail: string
  risk?: RiskLevel
  actionLabel: string
} & (
  | { threadId: ConversationId; target?: never }
  | { target: PageTarget; threadId?: never; result?: ResultBlock; legal?: boolean; wording?: string }
)
type ProactiveView = { revision: number; notices: ProactiveNoticeBlock[] }

export type Block =
  | { type: 'text'; text: string }
  | ({ type: 'pageLink'; label: string } & PageTarget)
  | { type: 'legalNotice' }
  | { type: 'dataTable'; columns: import('@/components/flowy').DataColumn[]; rows: import('@/components/flowy').DataValue[][]; source: string; updatedAt: string; how: string }
  | { type: 'ledgerExport'; code: import('@/lib/ledgerTemplates').TemplateCode; name: string; from: string; to: string; warnings: string[] }
  | {
      /** Thay đổi dữ liệu do AI đề xuất. Chỉ ghi sau khi người dùng duyệt. */
      type: 'agentStep'
      stepId: string
      title: string
      state: RunState
      entities?: ('ledger' | 'orders' | 'alerts' | 'shop' | 'products' | 'customers' | 'todos' | 'conversations' | 'bank' | 'customer_message')[]
      requiresPassword?: boolean
      messageDraft?: { text: string; conversationId: string | null }
      deliveryStatus?: import('@/lib/conversations').DeliveryStatus
      steps: { label: string; meta?: string; status: StepStatus }[]
      questions?: Question[]
      approveLabel: string
      undoNote: string
      doneText?: string
    }
  | ResultBlock
  | {
      type: 'riskAlert'
      alertId: string
      title: string
      level: Exclude<RiskLevel, 'low'>
      reasons: string[]
      /** Chỉ hành động an toàn, đảo ngược được. */
      safeActionLabel: string
      detectedNote?: string
    }
  | {
      /** Chỉ ở chat trung tâm. Mỗi luồng một thẻ, cập nhật tại chỗ. */
      type: 'threadSummary'
      threadId: ConversationId
      title: string
      status: Exclude<ThreadStatus, 'running'>
      updatedAt: string
      summary: string
    }
  | ProactiveNoticeBlock

export type Message =
  | { id: string; role: 'user'; text: string; files?: string[] }
  | { id: string; role: 'assistant'; blocks: Block[] }

export type Snapshot = {
  shopName: string
  /** Mới hoạt động nhất ở trước. */
  sessions: Session[]
  threads: Thread[]
  conversations: Record<ConversationId, Message[]>
  proactive?: ProactiveView
  /** Các hội thoại mà AI đang soạn trả lời. */
  typing: ConversationId[]
}

export type AIEvent =
  | { type: 'snapshot'; snapshot: Snapshot }
  /** Thêm mới, hoặc thay tin cũ cùng id. */
  | { type: 'message'; conversationId: ConversationId; message: Message }
  /** Thêm mới, hoặc thay luồng cũ cùng id. */
  | { type: 'thread'; thread: Thread }
  /** Thêm mới, hoặc thay phiên chat cùng id. */
  | { type: 'session'; session: Session }
  | { type: 'sessionRemoved'; sessionId: ConversationId }
  | { type: 'typing'; conversationId: ConversationId; value: boolean }
  | { type: 'proactive'; proactive: ProactiveView }
  | MessengerUpdate

/** File đã tải lên, dùng lại id khi gửi tin. */
export type Attachment = { fileId: string; name: string }

export type SendRequest = { conversationId: ConversationId; text: string; attachments: Attachment[] }
/** `session` có khi tin được gửi trong chat trung tâm. */
export type SendResult = { conversationId: ConversationId; session?: Session }

export type AnswerRequest = { stepId: string; questionId: string; option: string }

export type ApproveResponse = { message: string }
export type AIConnection = 'connecting' | 'connected' | 'disconnected'

export interface FlowyAI {
  /** Sự kiện đầu tiên luôn là 'snapshot'. Trả về hàm hủy đăng ký. */
  subscribe(listener: (event: AIEvent) => void, onConnection?: (state: AIConnection) => void): () => void
  /** Hàm duy nhất không gửi JSON: bản thật gửi multipart. */
  upload(file: File): Promise<Attachment>
  send(request: SendRequest): Promise<SendResult>
  /** Ẩn phiên khỏi lịch sử. */
  deleteSession(sessionId: ConversationId): Promise<void>
  answer(request: AnswerRequest): Promise<void>
  /** Trả về câu thông báo đã ghi gì, ở thì quá khứ, có số. */
  approve(stepId: string, password?: string): Promise<ApproveResponse>
  undo(stepId: string, password?: string): Promise<void>
  safeAction(alertId: string): Promise<void>
  dismissNotice(noticeId: string): Promise<void>
  refreshProactive(): Promise<void>
  dismissProactive(noticeId: string): Promise<void>
}
