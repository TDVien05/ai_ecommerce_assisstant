import { Database, MessageSquare, Moon, Settings, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Navigate, useMatch, useNavigate } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import { AppShell, EmptyState, PageTitle, StateLabel, THREAD_STATUS_LABEL, ThreadBreadcrumb } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { ChatView } from '@/features/app/ChatView'
import { FeaturePage } from '@/features/app/FeaturePage'
import { FEATURES } from '@/features/app/features'
import { useFlowy } from '@/features/app/useFlowy'
import { HUB } from '@/lib/ai'
import { useAuth } from '@/features/auth/useAuth'
import { isReal } from '@/lib/realApi'

/** Màn hình chính: "/" chat trung tâm, "/threads/:id" luồng việc, "/pages/:id" trang chức năng. */
export default function AppPage() {
  const { session } = useAuth()
  if (!session?.shop.isDemo && !isReal('assistant')) return <EmptyApp />
  return <DemoApp />
}

function DemoApp() {
  const { state, connection } = useFlowy()
  const { session, logout } = useAuth()
  const navigate = useNavigate()
  const threadId = useMatch('/threads/:id')?.params.id
  const featureId = useMatch('/pages/:id')?.params.id
  const atHub = Boolean(useMatch('/app'))

  if (!state) return <div role="status" className="grid min-h-screen place-items-center text-muted-foreground">{connection === 'disconnected' ? 'Không kết nối được chat. Mình đang thử lại.' : 'Đang kết nối chat…'}</div>

  const thread = state.threads.find((t) => t.id === threadId)
  const feature = FEATURES.find((f) => f.id === featureId) ?? (featureId === 'settings' ? SETTINGS : undefined)
  if (!atHub && !thread && !feature) return <Navigate to="/app" replace />

  const conversationId = thread?.id ?? HUB
  const go = (id: string) => {
    if (id === HUB) navigate('/app')
    else if (FEATURES.some((f) => f.id === id)) navigate(`/pages/${id}`)
    else if (id === 'settings') navigate('/pages/settings')
    else navigate(`/threads/${id}`)
  }

  return (
    <AppShell
      shopName={session?.shop.name ?? state.shopName}
      hubPending={state.threads.filter((t) => t.status === 'alert' || t.status === 'waiting').length}
      threads={state.threads}
      features={FEATURES}
      activeId={feature?.id ?? conversationId}
      onNavigate={go}
      userActions={<UserActions onLogout={logout} />}
      topbar={
        <>
          {thread ? (
            <ThreadBreadcrumb title={thread.title} onBack={() => go(HUB)} />
          ) : (
            <PageTitle {...pageHeading(feature)} />
          )}
          <span className="flex-1" />
          {thread && <StateLabel muted={thread.status === 'done'}>{THREAD_STATUS_LABEL[thread.status]}</StateLabel>}
          {feature && (
            <Button variant="outline" onClick={() => go(HUB)}>
              Hỏi AI về trang này
            </Button>
          )}
        </>
      }
    >
      {feature ? (
        <FeaturePage id={feature.id} title={feature.label} about={feature.about} allowMock={session?.shop.isDemo === true} />
      ) : (
        <ChatView
          key={conversationId}
          conversationId={conversationId}
          messages={state.conversations[conversationId] ?? []}
          notices={state.proactive?.notices}
          typing={state.typing.includes(conversationId)}
          connected={connection === 'connected'}
          scope={thread?.scope}
          onOpenThread={go}
        />
      )}
    </AppShell>
  )
}

function EmptyApp() {
  const { session, logout } = useAuth()
  const navigate = useNavigate()
  const featureId = useMatch('/pages/:id')?.params.id
  const feature = FEATURES.find((item) => item.id === featureId) ?? (featureId === 'settings' ? SETTINGS : undefined)
  const go = (id: string) => navigate(id === HUB ? '/app' : `/pages/${id}`)
  return <AppShell shopName={session?.shop.name ?? ''} hubPending={0} threads={[]} features={FEATURES} activeId={feature?.id ?? HUB} onNavigate={go}
    userActions={<UserActions onLogout={logout} />}
    topbar={<PageTitle {...pageHeading(feature)} subtitle={feature && !(feature.id === 'settings' || feature.id === 'sources') ? undefined : pageHeading(feature).subtitle} />}>
    {feature && (feature.id === 'settings' || feature.id === 'sources' || (feature.id === 'messenger' && isReal('conversations'))) ? (
      <FeaturePage id={feature.id} title={feature.label} about={feature.about} allowMock={false} />
    ) : <div className="min-h-0 flex-1 overflow-y-auto bg-app-canvas"><div className="mx-auto flex min-h-full w-full max-w-5xl flex-col justify-center px-5 py-6">
      {feature ? (
        <EmptyState headingLevel="h1" icon={feature.icon} title={feature.label} description={feature.about} note="Chưa có dữ liệu. Hãy kết nối nguồn dữ liệu để bắt đầu." />
      ) : (
        <EmptyState headingLevel="h1" title="Chào mừng bạn đến với Flowy" description="Mình là Flowy. Bạn có thể bắt đầu bằng cách kết nối nguồn dữ liệu của cửa hàng." note="Các tính năng dữ liệu thật sẽ sẵn sàng khi kết nối máy chủ." actions={[{ id: 'sources', label: 'Xem nguồn dữ liệu', icon: Database, onClick: () => go('sources') }]} />
      )}
    </div></div>}
  </AppShell>
}

const SETTINGS = { id: 'settings', label: 'Cài đặt cửa hàng', about: 'Thông tin cửa hàng và tài khoản nhận tiền.', icon: Settings }

function pageHeading(feature?: { label: string; about: string; icon?: LucideIcon }) {
  return feature
    ? { icon: feature.icon ?? Settings, title: feature.label, subtitle: feature.about }
    : { icon: MessageSquare, title: 'Chat trung tâm', subtitle: 'Giao việc, hỏi đáp và duyệt đề xuất.' }
}

function UserActions({ onLogout }: { onLogout: () => void }) {
  return <>
    <ThemeToggle />
    <Button variant="ghost" onClick={() => { onLogout(); window.location.assign('/') }}>Đăng xuất</Button>
  </>
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const dark = resolvedTheme === 'dark'
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Đổi giao diện sáng/tối"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      {dark ? <Sun /> : <Moon />}
    </Button>
  )
}
