import { Link, Navigate } from 'react-router-dom'
import { ArrowRight, BookOpen, ChartNoAxesCombined, MessageSquare, ShieldAlert } from 'lucide-react'
import { AgentStep, AssistantMessage, Block, BlockBody, ResultCard, RevealText, RiskBadge, UserMessage } from '@/components/flowy'
import { buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { localFixture } from '@/lib/mockServer/localFixture'
import { cn } from '@/lib/utils'
import { cta as ctaClass, eyebrow, sectionTitle } from '@/lib/typography'
import { brandButton } from './publicStyles'
import { PublicShell } from './PublicPages'
import { useAuth } from './useAuth'
import { SlideStage } from './landing3d/SlideStage'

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

/** Tên các mục, theo thứ tự trong SlideStage; mỗi mục ứng với một hình của cảnh 3D. */
const slideLabels = ['Giới thiệu', 'Hỏi hoặc giao việc', 'Xem đề xuất', 'Bạn quyết định', 'Các việc Flowy hỗ trợ', 'Minh họa chat', 'Con số', 'Bắt đầu']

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
    <PublicShell brand fixed>
      <main id="main" tabIndex={-1} className="flex min-h-0 w-full flex-1 flex-col outline-none">
        <SlideStage labels={slideLabels}>
          <div className="app-surface">
            <p className={eyebrow}>Flowy · Trợ lý cho hộ kinh doanh</p>
            <h1 className="mt-5 text-[34px] leading-[1.12] font-light tracking-tight text-balance min-[860px]:text-[48px]">Quản lý dòng tiền, <span className="text-brand">rõ từng việc mỗi ngày</span></h1>
            <RevealText className="mt-6 max-w-md text-base leading-7 text-muted-foreground" text="Flowy giúp bạn theo dõi giao dịch, đơn hàng và sổ thu chi trong một nơi. Mọi thay đổi do AI đề xuất đều chờ bạn duyệt." />
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link to="/register" className={cn(buttonVariants({ size: 'lg', className: ctaClass }), brandButton)}>Tạo tài khoản<ArrowRight strokeWidth={1.75} /></Link>
              <Link to="/login" className={cn(buttonVariants({ size: 'lg', variant: 'ghost', className: ctaClass }))}>Đăng nhập</Link>
            </div>
            <ul className="mt-8 max-w-md text-sm text-muted-foreground">
              {promises.map((text) => (
                <li key={text} className="border-t py-2.5">{text}</li>
              ))}
            </ul>
          </div>

          {steps.map(({ title, body }, index) => (
            <div key={title}>
              <p className={eyebrow}>Bạn luôn là người quyết định</p>
              <span aria-hidden="true" className="mt-8 block text-[56px] leading-none font-extralight text-brand tabular-nums">0{index + 1}</span>
              <h2 className={cn(sectionTitle, 'mt-6')}>{title}</h2>
              <p className="mt-3 max-w-sm text-base leading-7 text-muted-foreground">{body}</p>
            </div>
          ))}

          <section aria-labelledby="features-title">
            <h2 id="features-title" className={sectionTitle}>Các việc Flowy hỗ trợ</h2>
            <ul className="mt-8 grid sm:grid-cols-2 sm:gap-x-8">
              {features.map(({ icon: Icon, title, body }) => (
                <li key={title} className="border-t py-4">
                  <Icon className="size-5 text-brand" strokeWidth={1.5} />
                  <h3 className="mt-3 text-base font-semibold">{title}</h3>
                  <p className="mt-1 text-base leading-7 text-muted-foreground">{body}</p>
                </li>
              ))}
            </ul>
          </section>

          <ChatPreview />

          <dl>
            {facts.map(({ value, label }) => (
              <div key={label} className="flex items-baseline gap-5 border-t py-6">
                <dd className="order-1 m-0 w-16 text-[56px] leading-none font-extralight text-brand tabular-nums">{value}</dd>
                <dt className="order-2 text-base text-muted-foreground">{label}</dt>
              </div>
            ))}
          </dl>

          <section aria-labelledby="start-title" className="app-surface">
            <h2 id="start-title" className={sectionTitle}>Bắt đầu với cửa hàng của bạn</h2>
            <p className="mt-3 max-w-md text-base leading-7 text-muted-foreground">Tạo tài khoản, rồi xem các nguồn dữ liệu của cửa hàng.</p>
            <Link to="/register" className={cn(buttonVariants({ size: 'lg', className: cn(ctaClass, 'mt-6') }), brandButton)}>Tạo tài khoản<ArrowRight strokeWidth={1.75} /></Link>
          </section>
        </SlideStage>
      </main>
    </PublicShell>
  )
}
