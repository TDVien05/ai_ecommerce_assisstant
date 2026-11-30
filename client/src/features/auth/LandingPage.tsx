import { Link, Navigate } from 'react-router-dom'
import { ArrowRight, BookOpen, ChartNoAxesCombined, Check, MessageSquare, ShieldAlert } from 'lucide-react'
import { AgentStep, AssistantMessage, Block, BlockBody, ResultCard, RevealBlock, RevealText, RiskBadge, UserMessage } from '@/components/flowy'
import { buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { localFixture } from '@/lib/mockServer/localFixture'
import { cn } from '@/lib/utils'
import { brandButton } from './publicStyles'
import { PublicShell } from './PublicPages'
import { useAuth } from './useAuth'

const promises = [
  'Bạn duyệt trước mọi thay đổi do AI đề xuất',
  'Dữ liệu đã ghi có thể hoàn tác',
  'Số liệu kèm nguồn và cách tính',
]

const facts = [
  { value: '1', label: 'chat trung tâm cho mọi việc' },
  { value: '7', label: 'mẫu sổ tham khảo theo TT 152' },
  { value: '3', label: 'mức rủi ro, luôn có nhãn chữ' },
]

const steps = [
  { title: 'Hỏi hoặc giao việc', body: 'Nhắn trong chat, ví dụ để tra thu chi hoặc xem đơn.' },
  { title: 'Xem đề xuất', body: 'Thay đổi dữ liệu hiện thành từng bước để bạn kiểm tra.' },
  { title: 'Bạn quyết định', body: 'Duyệt hoặc bỏ qua. Dữ liệu đã ghi có thể hoàn tác.' },
]

const features = [
  { icon: MessageSquare, title: 'Thư ký chủ động', body: 'Theo dõi công việc và nhắc khi cần bạn xem.' },
  { icon: ChartNoAxesCombined, title: 'Giao dịch rõ ràng', body: 'Tách khoản kinh doanh và cá nhân.' },
  { icon: BookOpen, title: 'Sổ thu chi', body: 'Xem các mẫu sổ tham khảo.' },
  { icon: ShieldAlert, title: 'Cảnh báo đơn hàng', body: 'Nhắc kiểm tra dấu hiệu bất thường.' },
]

const ctaClass = 'h-11 gap-2 px-4'
const sectionTitle = 'text-[22px] font-semibold tracking-tight'

/** Dữ liệu minh họa, không kết nối cửa hàng hay thực hiện thay đổi. */
function ChatPreview() {
  return (
    <section aria-label="Minh họa chat Flowy" className="overflow-hidden rounded-card border bg-card text-sm text-card-foreground shadow-card">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
        <span className="font-semibold">Chat trung tâm</span>
        <span className="rounded-sm border px-1.5 text-xs leading-5 font-semibold tracking-[0.06em] text-muted-foreground uppercase">Minh họa</span>
      </div>
      <div className="flex flex-col gap-3 px-4 py-4">
        <UserMessage>Hôm nay cửa hàng có gì cần xem?</UserMessage>
        <AssistantMessage>
          <p>Mình thấy một đơn cần kiểm tra và một việc đang chờ bạn duyệt.</p>
          <Block tone="danger">
            <BlockBody>
              <div className="flex flex-wrap items-center justify-between gap-1"><strong>Đơn có dấu hiệu bất thường</strong><RiskBadge level="high" /></div>
              <p className="text-xs text-muted-foreground">Khách gửi ảnh chuyển khoản, ngân hàng chưa báo tiền vào.</p>
            </BlockBody>
          </Block>
          {/* Số tiền chỉ hiện khi có dữ liệu cục bộ; không viết số tiền trong mã giao diện. */}
          {localFixture.landingRevenue && (
            <div className="border p-2">
              <ResultCard
                metrics={[{ label: 'Doanh thu hôm nay', value: localFixture.landingRevenue.amount }]}
                source={localFixture.landingRevenue.source}
                updatedAt={localFixture.landingRevenue.updatedAt}
                how={[{ label: 'Doanh thu đã ghi', value: localFixture.landingRevenue.amount, total: true }]}
              />
            </div>
          )}
          <fieldset disabled aria-label="Ví dụ bước chờ duyệt">
            <AgentStep
              title="Ghi giao dịch vào sổ"
              state="waiting"
              steps={[
                { label: 'Đọc file sao kê CSV', status: 'done' },
                { label: 'Phân loại tạm các khoản thu chi', status: 'done' },
                { label: 'Bạn kiểm tra trước khi ghi sổ', status: 'needs' },
              ]}
              approveLabel="Duyệt và ghi sổ"
              onApprove={() => {}}
              onSkip={() => {}}
            />
          </fieldset>
        </AssistantMessage>
      </div>
      <div className="border-t px-4 py-2.5"><Input className="h-11 rounded-card" disabled aria-label="Ô nhập tin minh họa" placeholder="Nhắn cho Flowy…" /></div>
    </section>
  )
}

export function LandingPage() {
  const { session, loading } = useAuth()
  if (!loading && session) return <Navigate to="/app" replace />

  return (
    <PublicShell brand>
      <main id="main" tabIndex={-1} className="flex w-full flex-1 flex-col">
        <div>
        <div className="mx-auto grid w-full max-w-6xl items-center gap-8 px-5 py-8 min-[860px]:grid-cols-2 min-[860px]:py-12 lg:gap-12">
          <div className="app-surface">
            <p className="inline-flex items-center gap-2 rounded-control bg-brand-soft px-3 py-1.5 text-brand text-xs font-semibold tracking-[0.06em] uppercase">
              <span className="size-2 rounded-xs bg-brand" />Flowy · Trợ lý cho hộ kinh doanh
            </p>
            <h1 className="mt-4 text-[28px] leading-tight font-semibold tracking-tight text-balance min-[860px]:text-[40px]">Quản lý dòng tiền, <span className="text-brand">rõ từng việc mỗi ngày</span></h1>
            <RevealText className="mt-4 max-w-md text-base text-muted-foreground" text="Flowy giúp bạn theo dõi giao dịch, đơn hàng và sổ thu chi trong một nơi. Mọi thay đổi do AI đề xuất đều chờ bạn duyệt." />
            <div className="mt-6 flex flex-wrap gap-2">
              <Link to="/register" className={cn(buttonVariants({ size: 'lg', className: ctaClass }), brandButton)}>Tạo tài khoản<ArrowRight strokeWidth={1.75} /></Link>
              <Link to="/login" className={cn(buttonVariants({ size: 'lg', variant: 'outline', className: ctaClass }))}>Đăng nhập</Link>
            </div>
            <ul className="mt-6 space-y-2 border-t pt-4 text-base">
              {promises.map((text) => (
                <li key={text} className="flex items-start gap-2"><Check className="mt-1 size-4 shrink-0 text-brand" strokeWidth={1.75} />{text}</li>
              ))}
            </ul>
          </div>
          <ChatPreview />
        </div>
        </div>

        <div className="app-surface mx-auto flex w-full max-w-6xl flex-col gap-12 px-5 py-12">

        <RevealBlock delay={0.1} className="grid overflow-hidden rounded-card bg-brand-panel text-brand-panel-foreground shadow-card sm:grid-cols-3">
          {facts.map(({ value, label }) => (
            <div key={label} className="flex items-baseline gap-3 border-b border-brand-panel-muted/30 p-4 last:border-b-0 sm:border-r sm:border-b-0 sm:last:border-r-0">
              <strong className="text-[28px] leading-none font-semibold text-brand-highlight tabular-nums">{value}</strong>
              <span className="text-base text-brand-panel-muted">{label}</span>
            </div>
          ))}
        </RevealBlock>

        <section aria-labelledby="how-title">
          <h2 id="how-title" className={sectionTitle}>Bạn luôn là người quyết định</h2>
          <ol className="mt-4 grid gap-3 min-[860px]:grid-cols-3">
            {steps.map(({ title, body }, index) => (
              <li key={title} className="rounded-card border bg-app-surface p-5 shadow-card">
                <span aria-hidden="true" className="grid size-10 place-items-center rounded-control bg-brand text-sm font-semibold text-brand-foreground">{index + 1}</span>
                <h3 className="mt-3 text-base font-semibold">{title}</h3>
                <p className="mt-1 text-base text-muted-foreground">{body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="features-title">
          <h2 id="features-title" className={sectionTitle}>Các việc Flowy hỗ trợ</h2>
          <RevealBlock delay={0.2} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(({ icon: Icon, title, body }) => (
              <div key={title} className="border p-5">
                <span className="grid size-12 place-items-center rounded-control bg-brand-soft text-brand"><Icon className="size-5" strokeWidth={1.75} /></span>
                <h3 className="mt-3 text-base font-semibold">{title}</h3>
                <p className="mt-1 text-base text-muted-foreground">{body}</p>
              </div>
            ))}
          </RevealBlock>
        </section>

        <section aria-labelledby="start-title" className="flex flex-wrap items-center justify-between gap-4 rounded-card bg-brand-panel p-6 text-brand-panel-foreground shadow-card">
          <div>
            <h2 id="start-title" className={sectionTitle}>Bắt đầu với cửa hàng của bạn</h2>
            <p className="mt-1 text-base text-brand-panel-muted">Tạo tài khoản, rồi xem các nguồn dữ liệu của cửa hàng.</p>
          </div>
          <Link to="/register" className={cn(buttonVariants({ size: 'lg', className: ctaClass }), 'bg-brand-highlight text-brand-highlight-foreground hover:bg-brand-highlight/90', 'focus-visible:outline-brand-panel-foreground')}>Tạo tài khoản<ArrowRight strokeWidth={1.75} /></Link>
        </section>
        </div>
      </main>
    </PublicShell>
  )
}
