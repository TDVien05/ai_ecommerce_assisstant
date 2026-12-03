import { Block, BlockBody } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import type { CareReport } from '@/lib/conversations'
import { previewText } from './messageImages'

const waiting: Record<string, string> = {
  CONVERSATION_BUSY: 'Hội thoại đang dở: khách chờ trả lời, còn bản nháp hoặc báo giá. Mình hỏi thăm khi hội thoại đã yên.',
  WINDOW_CLOSED: 'Khách nhắn lần cuối đã quá 24 giờ nên chưa gửi được. Mình hỏi thăm khi khách nhắn lại, trong 7 ngày kể từ lúc đơn hoàn tất.',
  AUTO_SEND_OFF: 'Máy chủ đang tắt tự gửi tin nên chưa gửi được câu hỏi thăm.',
  NOT_CONFIGURED: 'Trang Facebook chưa dùng được nên chưa gửi được câu hỏi thăm.',
}
const replied = {
  OK: 'Khách hài lòng.',
  ISSUE: 'Khách báo có vấn đề. AI đã tắt cho hội thoại này, bạn trả lời khách.',
  UNCLEAR: 'Mình chưa hiểu được phản hồi này. AI đã tắt cho hội thoại này, bạn xem và trả lời khách.',
}

function headline(report: CareReport) {
  if (report.status === 'PENDING') return 'Câu hỏi thăm sẽ được gửi trong ít phút.'
  if (report.status === 'WAITING') return waiting[report.reason ?? ''] ?? 'Chưa gửi được câu hỏi thăm.'
  if (report.status === 'ASKED') return 'Đã hỏi thăm, đang chờ khách trả lời.'
  if (report.status === 'FAILED') return 'Không gửi được câu hỏi thăm. Bạn liên hệ khách nếu cần.'
  return replied[report.outcome ?? 'UNCLEAR']
}

/** Báo cáo chăm sóc sau đơn của một hội thoại. Câu đã đọc xong thì ẩn. */
export function CareReportBlock({ report, disabled, onSeen }: { report: CareReport; disabled: boolean; onSeen?: () => void }) {
  if ((report.status === 'REPLIED' || report.status === 'FAILED') && !report.unseen) return null
  const attention = report.outcome === 'ISSUE' || report.outcome === 'UNCLEAR'
  return (
    <Block tone={attention ? 'attention' : 'default'} className="mx-4 mt-3 max-h-28 shrink-0 overflow-y-auto min-[860px]:max-h-48" aria-label="Chăm sóc sau đơn">
      <BlockBody>
        <p className="m-0 text-sm font-semibold">Chăm sóc sau đơn {report.orderCode}</p>
        <p role="status" className="m-0 text-sm">{headline(report)}</p>
        {report.summary && <p className="m-0 text-sm">Tóm tắt: {report.summary}</p>}
        {report.replyText && <p className="m-0 text-sm break-words text-muted-foreground">Khách viết: “{previewText(report.replyText)}”</p>}
        {report.unseen && onSeen && <Button variant="outline" className="self-start" disabled={disabled} onClick={onSeen}>Đánh dấu đã đọc</Button>}
      </BlockBody>
    </Block>
  )
}
