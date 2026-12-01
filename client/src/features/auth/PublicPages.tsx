import { useState, useSyncExternalStore } from 'react'
import type { FormEvent, ReactNode, RefObject } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Loader2, Moon, Sun } from 'lucide-react'
import { useTheme } from 'next-themes'
import { FlowyMark, FormField, SkipLink } from '@/components/flowy'
import { Button, buttonVariants } from '@/components/ui/button'
import { useSmoothScroll } from '@/hooks/useSmoothScroll'
import { cn } from '@/lib/utils'
import { cta, eyebrow, eyebrowMuted, hairlineItem, lead, sectionTitle } from '@/lib/typography'
import { brandButton, textLink } from './publicStyles'
import { BlockFigure } from './landing3d/BlockFigure'
import { useAuth } from './useAuth'
import { useFieldErrors, validEmail } from './formErrors'
import type { FieldError } from './formErrors'

/** `fixed`: trang một màn hình, không cuộn bằng window (trang giới thiệu tự chuyển mục). */
export function PublicShell({ children, brand = false, fixed = false }: { children: ReactNode; brand?: boolean; fixed?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme()
  useSmoothScroll(!fixed)
  return <div className={cn('flex flex-col bg-app-canvas text-foreground', fixed ? 'h-dvh overflow-hidden' : 'min-h-dvh')}>
    <SkipLink />
    <header className="app-chrome shrink-0 border-b bg-app-surface"><div className="mx-auto flex min-h-16 max-w-6xl items-center gap-1 px-3 py-2 min-[400px]:gap-2 min-[400px]:px-5">
      <Link to="/" className="flex min-h-11 items-center gap-1.5 rounded-control min-[400px]:gap-3"><FlowyMark className="size-8 min-[400px]:size-10" /><span className="leading-tight"><b className="block text-lg font-bold tracking-tight">Flowy</b><span className="block text-xs text-muted-foreground max-[639px]:hidden">Trợ lý vận hành cửa hàng</span></span></Link>
      <span className="flex-1" />
      <Link to="/login" className={cn(buttonVariants({ variant: 'outline', className: 'h-11 px-2 min-[400px]:px-3' }))}>Đăng nhập</Link>
      <Link to="/register" className={cn(buttonVariants({ className: 'h-11 px-2 min-[400px]:px-3' }), brand && brandButton)}>Đăng ký</Link>
      <Button variant="ghost" size="icon" className="size-11 cursor-pointer" aria-label="Đổi giao diện sáng/tối" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>{resolvedTheme === 'dark' ? <Sun /> : <Moon />}</Button>
    </div></header>
    {children}
    {!fixed && <footer className="shrink-0 border-t bg-app-surface px-5 py-1 text-center text-xs text-muted-foreground">Flowy · Trợ lý vận hành cửa hàng · <Link className="inline-flex min-h-11 items-center underline" to="/terms">Điều khoản</Link></footer>}
  </div>
}

const reasons = ['Theo dõi giao dịch và sổ thu chi.', 'Nhận nhắc nhở khi có đơn cần kiểm tra.', 'Chủ động duyệt trước mọi thay đổi.']
const WIDE = '(min-width: 860px)'
const subscribeWide = (onChange: () => void) => {
  const media = window.matchMedia(WIDE)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

/**
 * Khung đăng nhập và đăng ký: form bên trái, bên phải một hình khối 3D (`stage` là số thứ tự hình ở
 * landing3d/shapes.ts) kèm ba lý do dùng Flowy. Màn hẹp chỉ có form, và không nạp three.js.
 */
export function AuthLayout({ children, stage }: { children: ReactNode; stage: number }) {
  const wide = useSyncExternalStore(subscribeWide, () => window.matchMedia(WIDE).matches)
  return <PublicShell brand><main id="main" tabIndex={-1} className="mx-auto grid w-full max-w-5xl flex-1 items-center gap-12 px-5 py-8 min-[860px]:grid-cols-2 min-[860px]:gap-16">
    <div className="app-surface w-full max-w-md justify-self-center">{children}</div>
    <aside className="hidden min-[860px]:block">
      {wide && <BlockFigure stage={stage} className="h-72 w-full" />}
      <p className={cn(eyebrow, 'mt-6')}>Cùng Flowy mỗi ngày</p>
      <h2 className={cn(sectionTitle, 'mt-4')}>Mọi việc của cửa hàng, rõ ràng hơn</h2>
      <ul className="mt-6 max-w-sm">{reasons.map((text) => <li key={text} className={hairlineItem}>{text}</li>)}</ul>
    </aside>
  </main></PublicShell>
}

/**
 * Khung báo lỗi đầu form: nhận tiêu điểm sau khi gửi không được, mỗi lỗi là nút đưa tiêu điểm tới ô sai.
 * Lỗi từ máy chủ (không gắn với ô nào) chỉ là một dòng.
 */
export function ErrorSummary({ errors, serverError, innerRef }: { errors: FieldError[]; serverError?: string; innerRef: RefObject<HTMLDivElement | null> }) {
  if (!errors.length && !serverError) return null
  return <div ref={innerRef} role="alert" tabIndex={-1} className="border border-destructive p-3 text-sm outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
    <p className="m-0 font-semibold text-destructive">{serverError ? 'Chưa thực hiện được' : 'Cần kiểm tra lại'}</p>
    {serverError && <p className="m-0 mt-1">{serverError}</p>}
    {errors.length > 0 && <ul className="m-0 mt-1 list-none space-y-1 p-0">{errors.map(({ id, message }) => <li key={id}><button type="button" className={cn('min-h-6 cursor-pointer text-left', textLink)} onClick={() => document.getElementById(id)?.focus()}>{message}</button></li>)}</ul>}
  </div>
}

export function RegisterPage() {
  const { session, loading, register } = useAuth()
  const navigate = useNavigate()
  const [ownerName, setOwner] = useState(''); const [shopName, setShop] = useState(''); const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [confirm, setConfirm] = useState(''); const [acceptedTerms, setTerms] = useState(false); const [serverError, setServerError] = useState(''); const [busy, setBusy] = useState(false)
  const errors: FieldError[] = [
    ...(ownerName.trim() ? [] : [{ id: 'owner', message: 'Nhập tên chủ hộ.' }]),
    ...(shopName.trim() ? [] : [{ id: 'shop', message: 'Nhập tên cửa hàng.' }]),
    ...(validEmail(email) ? [] : [{ id: 'register-email', message: 'Nhập email đúng dạng, ví dụ ten@email.com.' }]),
    ...(password.length >= 8 ? [] : [{ id: 'register-password', message: 'Mật khẩu cần ít nhất 8 ký tự.' }]),
    ...(confirm === password ? [] : [{ id: 'confirm-password', message: 'Mật khẩu xác nhận chưa khớp.' }]),
    ...(acceptedTerms ? [] : [{ id: 'terms', message: 'Bạn cần đồng ý với điều khoản để tiếp tục.' }]),
  ]
  const form = useFieldErrors(errors)
  if (!loading && session) return <Navigate to="/app" replace />
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setServerError('')
    if (busy) return
    if (errors.length) return form.failed()
    setBusy(true)
    try { await register({ ownerName, shopName, email, password, acceptedTerms }); navigate('/app', { replace: true }) } catch (err) { setServerError(err instanceof Error ? err.message : 'Không thể đăng ký. Vui lòng thử lại.'); form.failed() } finally { setBusy(false) }
  }
  return <AuthLayout stage={7}>
    <p className={eyebrow}>Flowy · Đăng ký</p>
    <h1 className={cn(sectionTitle, 'mt-5')}>Tạo tài khoản</h1>
    <p className={cn(lead, 'mt-3')}>Bắt đầu với cửa hàng của bạn. Tất cả các ô đều bắt buộc.</p>
    <form className="mt-8 flex flex-col gap-6" onSubmit={submit} noValidate aria-busy={busy}>
      <ErrorSummary errors={form.shown} serverError={serverError} innerRef={form.summary} />
      <fieldset className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        <legend className={cn(eyebrowMuted, 'mb-4 p-0')}>Về cửa hàng</legend>
        <FormField label="Tên chủ hộ" id="owner" required value={ownerName} onChange={setOwner} onBlur={() => form.blur('owner')} error={form.message('owner')} autoComplete="name" />
        <FormField label="Tên cửa hàng" id="shop" required value={shopName} onChange={setShop} onBlur={() => form.blur('shop')} error={form.message('shop')} />
      </fieldset>
      <fieldset className="m-0 flex min-w-0 flex-col gap-4 border-0 border-t p-0 pt-6">
        <legend className={cn(eyebrowMuted, 'mb-4 p-0')}>Tài khoản đăng nhập</legend>
        <FormField label="Email" id="register-email" required value={email} onChange={setEmail} onBlur={() => form.blur('register-email')} error={form.message('register-email')} type="email" autoComplete="email" />
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Mật khẩu" id="register-password" secret="mật khẩu" required value={password} onChange={setPassword} onBlur={() => form.blur('register-password')} error={form.message('register-password')} hint="Ít nhất 8 ký tự." autoComplete="new-password" />
          <FormField label="Xác nhận mật khẩu" id="confirm-password" secret="mật khẩu xác nhận" required value={confirm} onChange={setConfirm} onBlur={() => form.blur('confirm-password')} error={form.message('confirm-password')} autoComplete="new-password" />
        </div>
      </fieldset>
      <div className="flex flex-col gap-1.5">
        <label className="flex min-h-11 items-center gap-2 text-sm"><input id="terms" type="checkbox" className="size-4 shrink-0 accent-brand" checked={acceptedTerms} aria-invalid={form.message('terms') ? true : undefined} onChange={(e) => { setTerms(e.target.checked); form.blur('terms') }} /> <span>Tôi đồng ý với <Link className={textLink} to="/terms" target="_blank">điều khoản sử dụng</Link>.</span></label>
        {form.message('terms') && <p className="m-0 text-sm text-destructive">{form.message('terms')}</p>}
      </div>
      <Button size="lg" className={cn(cta, 'w-full', brandButton)} type="submit" disabled={busy || loading}>{busy && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}{busy ? 'Đang tạo tài khoản…' : 'Đăng ký'}</Button>
    </form>
    <p className="mt-6 border-t pt-4 text-sm">Đã có tài khoản? <Link className={cn('inline-flex min-h-11 items-center', textLink)} to="/login">Đăng nhập</Link></p>
  </AuthLayout>
}

const terms = ['Flowy là sản phẩm dự thi, hỗ trợ hộ kinh doanh theo dõi hoạt động cửa hàng.', 'Dữ liệu bạn cung cấp được dùng để vận hành ứng dụng; nhóm không bán dữ liệu này.', 'AI có thể đưa ra thông tin chưa chính xác. Chủ hộ cần kiểm tra và chịu trách nhiệm về quyết định cuối cùng.', 'Liên hệ nhóm phát triển Flowy để được hỗ trợ.']

export function TermsPage() {
  return <PublicShell brand><main id="main" tabIndex={-1} className="app-surface mx-auto w-full max-w-2xl flex-1 px-5 py-10"><article className="space-y-5">
    <p className={eyebrow}>Flowy · Điều khoản</p>
    <h1 className={sectionTitle}>Điều khoản sử dụng</h1>
    <p className="inline-block rounded-control border border-brand bg-brand-soft px-2 text-sm text-brand">Bản nháp, đang chờ hoàn thiện.</p>
    <div className="space-y-1">{terms.map((text) => <p key={text} className={cn(lead, 'border-t py-3 text-foreground')}>{text}</p>)}</div>
  </article></main></PublicShell>
}
