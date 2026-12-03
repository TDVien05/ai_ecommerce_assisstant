import type { LucideIcon } from 'lucide-react'
import { MessageSquare, Settings } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FlowyMark } from './FlowyMark'
import { SkipLink } from './SkipLink'
import { ChatHistoryList, type ChatHistoryItem } from './ChatHistoryList'

export type NavNotice = {
  count: number
  /** Nói rõ đang chờ gì, ví dụ "2 đơn chờ giao". Là `title` của nút: hiện khi rê chuột và được trình đọc màn hình đọc. */
  detail: string
  /** `alert` cho cảnh báo rủi ro. */
  tone?: 'alert'
}
export type FeatureNavItem = { id: string; label: string; icon: LucideIcon; notice?: NavNotice }

type AppShellProps = {
  shopName: string
  /** Ẩn Chat trung tâm và lịch sử chat, cho tài khoản không dùng được trợ lý. */
  hideHub?: boolean
  /** Tên mục cuối sidebar, mặc định "Cài đặt cửa hàng". */
  settingsLabel?: string
  /** Số việc đang chờ người dùng ở Chat trung tâm. */
  hubPending?: number
  /** Các phiên chat trung tâm, mới nhất trước. */
  sessions?: ChatHistoryItem[]
  onDeleteSession?: (id: string) => Promise<void>
  features: FeatureNavItem[]
  /** "hub" (phiên mới chưa lưu), id của một phiên chat, một luồng hoặc một trang chức năng. */
  activeId: string
  onNavigate: (id: string) => void
  /** Nội dung thanh tiêu đề trang (PageTitle hoặc đường dẫn, rồi nút của trang). */
  topbar: React.ReactNode
  /** Nút tài khoản ở góc phải đầu ứng dụng (đổi giao diện, đăng xuất). */
  userActions?: React.ReactNode
  children: React.ReactNode
  className?: string
}

/**
 * Khung ứng dụng: đầu trang, sidebar (Chat trung tâm, Lịch sử chat, Chức năng, Cài đặt) và vùng chính.
 * Mở app luôn vào một phiên mới của Chat trung tâm (activeId="hub").
 */
export function AppShell(props: AppShellProps) {
  const { shopName, hubPending = 0, sessions = [], features, activeId, onNavigate, hideHub = false, settingsLabel = 'Cài đặt cửa hàng' } = props
  const settingsActive = activeId === 'settings'
  return (
    <div className={cn('grid h-dvh grid-cols-1 grid-rows-[auto_minmax(0,1fr)] bg-app-surface text-foreground', props.className)}>
      <SkipLink />
      <header className="app-chrome flex min-h-14 items-center gap-3 border-b px-3 min-[860px]:min-h-16 min-[860px]:px-5">
        <FlowyMark className="size-8 min-[860px]:size-10" />
        <div className="min-w-0 leading-tight">
          <b className="block text-lg font-bold tracking-tight">Flowy</b>
          <span className="block truncate text-xs text-muted-foreground max-[479px]:hidden">Trợ lý vận hành cửa hàng</span>
        </div>
        <span className="flex-1" />
        <span className="max-w-56 truncate text-sm font-semibold max-[639px]:hidden">{shopName}</span>
        {props.userActions}
      </header>

      <div className="grid min-h-0 grid-cols-1 grid-rows-[auto_minmax(0,1fr)] min-[860px]:grid-cols-[264px_minmax(0,1fr)] min-[860px]:grid-rows-1">
        <aside className="app-sidebar hidden min-h-0 flex-col border-r border-sidebar-border bg-app-sidebar text-sidebar-foreground min-[860px]:flex">
          {!hideHub && <div className="p-3">
            <button
              type="button"
              onClick={() => onNavigate('hub')}
              aria-current={activeId === 'hub' ? 'page' : undefined}
              title="Mở cuộc trò chuyện mới"
              className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-card bg-brand text-sm font-semibold text-brand-foreground shadow-card hover:bg-brand/90"
            >
              <MessageSquare className="size-4 shrink-0" strokeWidth={1.75} />
              Chat trung tâm
              <span className="sr-only"> · Cuộc trò chuyện mới</span>
              {hubPending > 0 && (
                <span className="grid h-5 min-w-5 place-items-center rounded-control bg-brand-foreground px-1.5 text-xs font-semibold text-brand">
                  {hubPending}
                </span>
              )}
            </button>
          </div>}
          <nav className="flex min-h-0 flex-1 flex-col overflow-y-auto pb-2">
            {!hideHub && <SidebarGroup label="Lịch sử chat">
              {sessions.length > 0 ? (
                <ChatHistoryList sessions={sessions} activeId={activeId} onSelect={onNavigate} onDelete={props.onDeleteSession} />
              ) : (
                <p className="px-2 text-sm text-muted-foreground">Chưa có phiên chat nào.</p>
              )}
            </SidebarGroup>}
            <SidebarGroup label="Chức năng" className={cn('hidden pt-4 md:flex', !hideHub && 'mt-auto')}>
              {features.map((f) => (
                <NavButton key={f.id} icon={f.icon} active={activeId === f.id} notice={f.notice} onClick={() => onNavigate(f.id)}>
                  {f.label}
                </NavButton>
              ))}
            </SidebarGroup>
            <SidebarGroup label="Cài đặt" className={cn('hidden border-t pt-2 md:flex', hideHub ? 'mt-auto' : 'mt-2')}>
              <NavButton icon={Settings} active={settingsActive} onClick={() => onNavigate('settings')}>
                {settingsLabel}
              </NavButton>
            </SidebarGroup>
          </nav>
        </aside>

        <nav aria-label="Điều hướng" className="app-sidebar flex items-center gap-2 overflow-x-auto overscroll-x-contain border-b bg-app-sidebar px-2 py-1 min-[860px]:hidden">
          {!hideHub && <MobileButton active={activeId === 'hub'} onClick={() => onNavigate('hub')}>
            Chat trung tâm<span className="sr-only"> · Cuộc trò chuyện mới</span>
          </MobileButton>}
          {features.map((f) => <MobileButton key={f.id} active={activeId === f.id} notice={f.notice} onClick={() => onNavigate(f.id)}>{f.label}</MobileButton>)}
          <MobileButton active={settingsActive} onClick={() => onNavigate('settings')}>{settingsLabel}</MobileButton>
          {sessions.slice(0, 8).map((session) => <MobileButton key={session.id} active={activeId === session.id} onClick={() => onNavigate(session.id)}>{session.title}</MobileButton>)}
        </nav>

        <main id="main" tabIndex={-1} className="flex min-h-0 min-w-0 flex-col">
          <div className="app-chrome flex min-h-12 shrink-0 items-center gap-2 border-b px-3 py-1 min-[860px]:min-h-16 min-[860px]:px-5 min-[860px]:py-2">{props.topbar}</div>
          {props.children}
        </main>
      </div>
    </div>
  )
}

/** Tiêu đề trong thanh trang: ô biểu tượng, tên trang và một dòng mô tả. */
export function PageTitle({ icon: Icon, title, subtitle }: { icon: LucideIcon; title: string; subtitle?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-control bg-brand-soft text-brand min-[860px]:size-10">
        <Icon className="size-5" strokeWidth={1.75} />
      </span>
      <div className="min-w-0 leading-tight">
        <b className="block truncate text-lg font-light tracking-tight">{title}</b>
        {subtitle && <span className="block truncate text-xs text-muted-foreground max-[639px]:hidden">{subtitle}</span>}
      </div>
    </div>
  )
}

function SidebarGroup({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col gap-1 px-3 py-1', className)}>
      <h4 className="mx-2 mt-1 mb-1 text-xs leading-4 font-semibold tracking-[0.14em] text-muted-foreground uppercase">
        {label}
      </h4>
      {children}
    </div>
  )
}

function NoticeCount({ notice }: { notice?: NavNotice }) {
  if (!notice || notice.count <= 0) return null
  // aria-hidden giữ tên nút đúng bằng tên trang; `title` của nút đọc phần việc đang chờ.
  return (
    <span aria-hidden="true" className={cn('grid h-5 min-w-5 shrink-0 place-items-center rounded-control px-1.5 text-xs font-semibold', notice.tone === 'alert' ? 'bg-risk-high-soft text-risk-high' : 'bg-brand text-brand-foreground')}>
      {notice.count > 99 ? '99+' : notice.count}
    </span>
  )
}

function NavButton({
  active,
  icon: Icon,
  children,
  notice,
  onClick,
}: {
  active?: boolean
  notice?: NavNotice
  icon: LucideIcon
  children: React.ReactNode
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      title={notice?.count ? notice.detail : undefined}
      className={cn(
        'flex h-11 w-full shrink-0 cursor-pointer items-center gap-3 rounded-card border border-transparent px-3 text-left',
        active ? 'border-border bg-sidebar-primary font-semibold text-sidebar-primary-foreground shadow-card' : 'hover:bg-sidebar-accent',
      )}
    >
      <Icon className="size-4 shrink-0" strokeWidth={1.75} />
      <span className="min-w-0 flex-1 truncate">{children}</span>
      <NoticeCount notice={notice} />
    </button>
  )
}

function MobileButton({ active, children, notice, onClick }: { active: boolean; children: React.ReactNode; notice?: NavNotice; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      title={notice?.count ? notice.detail : undefined}
      className={cn(
        'flex shrink-0 cursor-pointer items-center gap-2 rounded-control border border-transparent px-3 py-1.5 whitespace-nowrap',
        active ? 'border-border bg-sidebar-primary font-semibold text-sidebar-primary-foreground shadow-card' : 'hover:bg-sidebar-accent',
      )}
    >
      {children}
      <NoticeCount notice={notice} />
    </button>
  )
}

/** Vùng cuộn của chat: cột tối đa 680px căn giữa, khoảng cách tin nhắn 16px. */
export function ChatFeed({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-app-canvas">
      <div className="mx-auto flex max-w-[680px] flex-col gap-4 px-3 py-4 sm:px-5 sm:py-6">{children}</div>
    </div>
  )
}

/** Đáy khung chat, chứa Composer. */
export function ChatFooter({ children }: { children: React.ReactNode }) {
  return <div className="shrink-0 border-t bg-app-surface px-3 py-2 sm:px-5 sm:py-3">{children}</div>
}

/** Đường dẫn trên thanh trên khi đang trong một luồng: "Chat trung tâm / Ghi sổ sao kê 26/11". */
export function ThreadBreadcrumb({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <button type="button" onClick={onBack} className="text-muted-foreground hover:underline">
        Chat trung tâm
      </button>
      <span className="text-muted-foreground">/</span>
      <b className="truncate font-semibold">{title}</b>
    </span>
  )
}

/** Dòng phạm vi đầu luồng: nói luồng này chỉ làm đúng việc gì. */
export function ThreadScope({ children }: { children: React.ReactNode }) {
  return <div className="border border-dashed px-3 py-2 text-xs text-muted-foreground">{children}</div>
}
