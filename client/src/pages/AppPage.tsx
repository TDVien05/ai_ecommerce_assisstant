import { Database, KeyRound, MessageSquare, Moon, Settings, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { Navigate, useMatch, useNavigate } from 'react-router-dom'
import type { LucideIcon } from 'lucide-react'
import { AppShell, EmptyState, PageTitle, StateLabel, THREAD_STATUS_LABEL, ThreadBreadcrumb } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { ChatView } from '@/features/app/ChatView'
import { FeaturePage } from '@/features/app/FeaturePage'
import { FEATURES } from '@/features/app/features'
import { useNavNotices } from '@/features/app/useNavNotices'
import { useFlowy } from '@/features/app/useFlowy'
import { ai, ALERTS, HUB, type Block, type ProactiveNoticeBlock, type SendResult, type Snapshot } from '@/lib/ai'
import { useAuth } from '@/features/auth/useAuth'
import { canOpen } from '@/features/auth/access'
import { PasswordSettings } from '@/features/settings/PasswordSettings'
import { isReal } from '@/lib/realApi'

/** Màn hình chính: "/app" phiên chat mới, "/sessions/:id" phiên đã lưu, "/threads/:id" luồng việc, "/pages/:id" trang chức năng. */
export default function AppPage() {
  const { session } = useAuth()
  // Nhân viên không dùng được trợ lý, nên khung của họ không mở dòng sự kiện của Chat trung tâm.
  if (session?.user.role === 'STAFF') return <StaffApp />
  if (!session?.shop.isDemo && !isReal('assistant')) return <EmptyApp />
  return <DemoApp />
}

function StaffApp() {
  const { session, logout } = useAuth()
  const navigate = useNavigate()
  const featureId = useMatch('/pages/:id')?.params.id
  const features = useNavNotices(false).filter((item) => canOpen('STAFF', item.id))
  const feature = features.find((item) => item.id === featureId)
  const settings = featureId === 'settings'
  if (!feature && !settings) return <Navigate to="/pages/orders" replace />
  return <AppShell hideHub settingsLabel={ACCOUNT.label} shopName={session?.shop.name ?? ''} features={features} activeId={featureId!} onNavigate={(id) => navigate(`/pages/${id}`)}
    userActions={<UserActions onLogout={logout} />}
    topbar={<PageTitle {...pageHeading(feature ?? ACCOUNT)} />}>
    {feature ? <FeaturePage id={feature.id} title={feature.label} about={feature.about} allowMock={false} />
      : <div className="app-surface min-h-0 flex-1 overflow-y-auto bg-app-canvas"><div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-5 py-6"><h1 className="sr-only">{ACCOUNT.label}</h1><PasswordSettings /></div></div>}
  </AppShell>
}

function DemoApp() {
  const { state, connection, apply } = useFlowy()
  const { session, logout } = useAuth()
  const navigate = useNavigate()
  const threadId = useMatch('/threads/:id')?.params.id
  const featureId = useMatch('/pages/:id')?.params.id
  const sessionId = useMatch('/sessions/:id')?.params.id
  const atHub = Boolean(useMatch('/app'))
  const features = useNavNotices(session?.shop.isDemo === true)

  if (!state) return <div role="status" className="grid min-h-screen place-items-center text-muted-foreground">{connection === 'disconnected' ? 'Không kết nối được chat. Mình đang thử lại.' : 'Đang kết nối chat…'}</div>

  const thread = state.threads.find((t) => t.id === threadId)
  const feature = FEATURES.find((f) => f.id === featureId) ?? (featureId === 'settings' ? SETTINGS : undefined)
  const chat = state.sessions.find((item) => item.id === sessionId)
  if (!atHub && !thread && !feature && !chat) return <Navigate to="/app" replace />

  const conversationId = thread?.id ?? chat?.id ?? HUB
  const go = (id: string) => {
    if (id === HUB) navigate('/app')
    else if (FEATURES.some((f) => f.id === id)) navigate(`/pages/${id}`)
    else if (id === 'settings') navigate('/pages/settings')
    else if (state.sessions.some((item) => item.id === id)) navigate(`/sessions/${id}`)
    else navigate(`/threads/${id}`)
  }
  const sent = (result: SendResult) => {
    if (!result.session) return
    apply({ type: 'session', session: result.session })
    // Phiên vừa được lưu: mở nó, trừ khi người dùng đã chuyển sang nơi khác trong lúc gửi.
    if (conversationId === HUB && window.location.pathname === '/app') navigate(`/sessions/${result.conversationId}`, { replace: true })
  }
  const deleteSession = async (id: string) => {
    await ai.deleteSession(id)
    apply({ type: 'sessionRemoved', sessionId: id })
  }

  return (
    <AppShell
      shopName={session?.shop.name ?? state.shopName}
      hubPending={state.threads.filter((t) => t.status === 'alert' || t.status === 'waiting').length}
      sessions={state.sessions}
      onDeleteSession={deleteSession}
      features={features}
      activeId={feature?.id ?? conversationId}
      onNavigate={go}
      userActions={<UserActions onLogout={logout} />}
      topbar={
        <>
          {thread ? (
            <ThreadBreadcrumb title={thread.title} onBack={() => go(HUB)} />
          ) : (
            <PageTitle {...pageHeading(feature)} {...(!feature && chat ? { subtitle: chat.title } : {})} />
          )}
          <span className="flex-1" />
          {thread && <StateLabel muted={thread.status === 'done'}>{THREAD_STATUS_LABEL[thread.status]}</StateLabel>}
        </>
      }
    >
      {feature ? (
        <FeaturePage id={feature.id} title={feature.label} about={feature.about} allowMock={session?.shop.isDemo === true} />
      ) : (
        <ChatView
          key={conversationId}
          conversationId={conversationId}
          messages={conversationId === HUB ? [] : state.conversations[conversationId] ?? []}
          notices={[...alertNotices(state), ...(state.proactive?.notices ?? [])]}
          startedAt={chat?.createdAt}
          onSent={sent}
          typing={state.typing.includes(conversationId)}
          connected={connection === 'connected'}
          scope={thread?.scope}
          onOpenThread={go}
        />
      )}
    </AppShell>
  )
}

/** Nhắc nhở của các cảnh báo còn mở, mới nhất trước. Luồng cảnh báo đã xong thì nhắc nhở không còn. */
function alertNotices(state: Snapshot) {
  const closed = new Set(state.threads.filter((thread) => thread.status === 'done').map((thread) => thread.id))
  return (state.conversations[ALERTS] ?? [])
    .flatMap((message) => (message.role === 'assistant' ? message.blocks : []))
    .filter((block: Block): block is ProactiveNoticeBlock => block.type === 'proactiveNotice' && !(block.threadId && closed.has(block.threadId)))
    .reverse()
}

function EmptyApp() {
  const { session, logout } = useAuth()
  const navigate = useNavigate()
  const featureId = useMatch('/pages/:id')?.params.id
  const feature = FEATURES.find((item) => item.id === featureId) ?? (featureId === 'settings' ? SETTINGS : undefined)
  const go = (id: string) => navigate(id === HUB ? '/app' : `/pages/${id}`)
  const features = useNavNotices(false)
  return <AppShell shopName={session?.shop.name ?? ''} hubPending={0} features={features} activeId={feature?.id ?? HUB} onNavigate={go}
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

const ACCOUNT = { id: 'settings', label: 'Tài khoản của tôi', about: 'Mật khẩu đăng nhập.', icon: KeyRound }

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
