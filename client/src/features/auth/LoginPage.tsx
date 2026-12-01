import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { FormField } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { cta, eyebrow, lead, sectionTitle } from '@/lib/typography'
import { cn } from '@/lib/utils'
import { useAuth } from './useAuth'
import { AuthLayout, ErrorSummary } from './PublicPages'
import { useFieldErrors, validEmail } from './formErrors'
import type { FieldError } from './formErrors'
import { brandButton, textLink } from './publicStyles'

export default function LoginPage() {
  const { session, loading, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const errors: FieldError[] = [
    ...(validEmail(email) ? [] : [{ id: 'email', message: 'Nhập email đúng dạng, ví dụ ten@email.com.' }]),
    ...(password ? [] : [{ id: 'password', message: 'Nhập mật khẩu.' }]),
  ]
  const form = useFieldErrors(errors)
  const destination = typeof location.state?.from === 'string' && location.state.from.startsWith('/') && !location.state.from.startsWith('//') ? location.state.from : '/app'
  if (!loading && session) return <Navigate to={destination} replace />
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setServerError('')
    if (submitting) return
    if (errors.length) return form.failed()
    setSubmitting(true)
    try { await login({ email, password }); navigate(destination, { replace: true }) }
    catch (err) { setServerError(err instanceof Error ? err.message : 'Không thể đăng nhập. Kiểm tra kết nối và thử lại.'); form.failed() }
    finally { setSubmitting(false) }
  }
  return <AuthLayout stage={0}>
    <div className="w-full">
      <p className={eyebrow}>Flowy · Đăng nhập</p>
      <h1 className={cn(sectionTitle, 'mt-5')}>Đăng nhập</h1>
      <p className={cn(lead, 'mt-3')}>Đăng nhập để tiếp tục quản lý cửa hàng.</p>
      <form className="mt-8 flex flex-col gap-4" onSubmit={submit} noValidate aria-busy={submitting}>
        <ErrorSummary errors={form.shown} serverError={serverError} innerRef={form.summary} />
        <FormField label="Email" id="email" type="email" autoComplete="username" required value={email} onChange={setEmail} onBlur={() => form.blur('email')} error={form.message('email')} />
        <FormField label="Mật khẩu" id="password" secret="mật khẩu" autoComplete="current-password" required value={password} onChange={setPassword} onBlur={() => form.blur('password')} error={form.message('password')} />
        <Button type="submit" size="lg" className={cn(cta, 'mt-2 w-full', brandButton)} disabled={submitting || loading}>{submitting && <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" />}{submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}</Button>
      </form>
      <p className="mt-6 border-t pt-4 text-sm">Chưa có tài khoản? <Link className={cn('inline-flex min-h-11 items-center', textLink)} to="/register">Đăng ký</Link></p>
    </div>
  </AuthLayout>
}
