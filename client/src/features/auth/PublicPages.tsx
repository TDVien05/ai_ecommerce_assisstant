import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Check, Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { AssistantMessage, FlowyMark, SkipLink } from '@/components/flowy'
import { Button, buttonVariants } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useSmoothScroll } from '@/hooks/useSmoothScroll'
import { cn } from '@/lib/utils'
import { brandButton, textLink } from './publicStyles'
import { useAuth } from './useAuth'

export function PublicShell({ children, brand = false }: { children: ReactNode; brand?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme()
  useSmoothScroll()
  return <div className="flex min-h-dvh flex-col bg-app-canvas text-foreground">
    <SkipLink />
    <header className="app-chrome shrink-0 border-b bg-app-surface"><div className="mx-auto flex min-h-16 max-w-6xl items-center gap-1 px-3 py-2 min-[400px]:gap-2 min-[400px]:px-5">
      <Link to="/" className="flex min-h-11 items-center gap-1.5 rounded-control min-[400px]:gap-3"><FlowyMark className="size-8 min-[400px]:size-10" /><span className="leading-tight"><b className="block text-lg font-bold tracking-tight">Flowy</b><span className="block text-xs text-muted-foreground max-[639px]:hidden">Trợ lý vận hành cửa hàng</span></span></Link>
      <span className="flex-1" />
      <Link to="/login" className={cn(buttonVariants({ variant: 'outline', className: 'h-11 px-2 min-[400px]:px-3' }))}>Đăng nhập</Link>
      <Link to="/register" className={cn(buttonVariants({ className: 'h-11 px-2 min-[400px]:px-3' }), brand && brandButton)}>Đăng ký</Link>
      <Button variant="ghost" size="icon" className="size-11 cursor-pointer" aria-label="Đổi giao diện sáng/tối" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>{resolvedTheme === 'dark' ? <Sun /> : <Moon />}</Button>
    </div></header>
    {children}
    <footer className="shrink-0 border-t bg-app-surface px-5 py-1 text-center text-xs text-muted-foreground">Flowy · Trợ lý vận hành cửa hàng · <Link className="inline-flex min-h-11 items-center underline" to="/terms">Điều khoản</Link></footer>
  </div>
}

const reasons = ['Theo dõi giao dịch và sổ thu chi.', 'Nhận nhắc nhở khi có đơn cần kiểm tra.', 'Chủ động duyệt trước mọi thay đổi.']

export function AuthLayout({ children }: { children: ReactNode }) {
  return <PublicShell brand><main id="main" tabIndex={-1} className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-8 px-5 py-6 min-[860px]:grid-cols-2"><div className="app-surface w-full max-w-md justify-self-center"><div className="rounded-card border p-5 min-[400px]:p-6">{children}</div></div><aside className="hidden rounded-card border border-brand/20 bg-brand-soft p-8 shadow-card min-[860px]:block"><p className="text-xs font-semibold tracking-wide text-brand">CÙNG FLOWY MỖI NGÀY</p><h2 className="mt-3 text-[22px] font-semibold">Mọi việc của cửa hàng, rõ ràng hơn</h2><ul className="mt-4 space-y-2 text-base">{reasons.map((text) => <li key={text} className="flex items-start gap-2"><Check className="mt-1 size-4 shrink-0 text-brand" strokeWidth={1.75} />{text}</li>)}</ul><div className="mt-6 rounded-card border bg-app-surface p-4 shadow-card"><AssistantMessage>Mình sẽ cùng bạn theo dõi cửa hàng và báo khi có việc cần xem.</AssistantMessage></div><p className="mt-2 text-xs text-muted-foreground">Nội dung minh họa</p></aside></main></PublicShell>
}

export function RegisterPage() {
  const { session, loading, register } = useAuth()
  const navigate = useNavigate()
  const [ownerName, setOwner] = useState(''); const [shopName, setShop] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState(''); const [acceptedTerms, setTerms] = useState(false); const [show, setShow] = useState(false); const [error, setError] = useState(''); const [busy, setBusy] = useState(false)
  if (!loading && session) return <Navigate to="/app" replace />
  async function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setError(''); if (password !== confirm) return setError('Mật khẩu xác nhận chưa khớp.'); if (password.length < 8) return setError('Mật khẩu cần ít nhất 8 ký tự.'); setBusy(true); try { await register({ ownerName, shopName, email, password, acceptedTerms }); navigate('/app', { replace: true }) } catch (err) { setError(err instanceof Error ? err.message : 'Không thể đăng ký. Vui lòng thử lại.') } finally { setBusy(false) } }
  return <AuthLayout><h1 className="text-[22px] font-semibold">Tạo tài khoản</h1><p className="mt-1 text-sm text-muted-foreground">Bắt đầu với cửa hàng của bạn.</p><form className="mt-4 space-y-3" onSubmit={submit}>
    <Field label="Tên chủ hộ" id="owner" value={ownerName} onChange={setOwner} autoComplete="name" /><Field label="Tên cửa hàng" id="shop" value={shopName} onChange={setShop} /><Field label="Email" id="register-email" value={email} onChange={setEmail} type="email" autoComplete="email" />
    <div className="grid gap-3 sm:grid-cols-2"><Field label="Mật khẩu" id="register-password" value={password} onChange={setPassword} type={show ? 'text' : 'password'} autoComplete="new-password" /><Field label="Xác nhận mật khẩu" id="confirm-password" value={confirm} onChange={setConfirm} type={show ? 'text' : 'password'} autoComplete="new-password" /></div>
    <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-brand" checked={show} onChange={(e) => setShow(e.target.checked)} /> Hiện mật khẩu</label><label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="size-4 shrink-0 accent-brand" required checked={acceptedTerms} onChange={(e) => setTerms(e.target.checked)} /> <span>Tôi đồng ý với <Link className={textLink} to="/terms" target="_blank">điều khoản sử dụng</Link>.</span></label>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<Button className={cn('h-11 w-full', brandButton)} type="submit" disabled={busy || loading}>{busy ? 'Đang tạo tài khoản…' : 'Đăng ký'}</Button><p className="text-sm">Đã có tài khoản? <Link className={cn('inline-flex min-h-11 items-center', textLink)} to="/login">Đăng nhập</Link></p></form></AuthLayout>
}

export function Field({ label, id, value, onChange, type = 'text', autoComplete }: { label: string; id: string; value: string; onChange: (value: string) => void; type?: string; autoComplete?: string }) { return <div className="space-y-1"><label htmlFor={id}>{label}</label><Input className="h-11 md:text-base" id={id} type={type} value={value} required autoComplete={autoComplete} onChange={(e) => onChange(e.target.value)} /></div> }

export function TermsPage() { return <PublicShell brand><main id="main" tabIndex={-1} className="app-surface mx-auto w-full max-w-2xl flex-1 px-5 py-8 text-base leading-7"><article className="space-y-4 rounded-card border p-5 min-[400px]:p-8"><h1 className="text-[22px] font-semibold">Điều khoản sử dụng</h1><p className="inline-block rounded-control border border-brand bg-brand-soft px-2 text-sm text-brand">Bản nháp, đang chờ hoàn thiện.</p><p>Flowy là sản phẩm dự thi, hỗ trợ hộ kinh doanh theo dõi hoạt động cửa hàng.</p><p>Dữ liệu bạn cung cấp được dùng để vận hành ứng dụng; nhóm không bán dữ liệu này.</p><p>AI có thể đưa ra thông tin chưa chính xác. Chủ hộ cần kiểm tra và chịu trách nhiệm về quyết định cuối cùng.</p><p>Liên hệ nhóm phát triển Flowy để được hỗ trợ.</p></article></main></PublicShell> }
