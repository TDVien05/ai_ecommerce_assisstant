import { useState, type FormEvent } from 'react'
import { FormField } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { auth } from '@/lib/auth'
import { subTitle } from '@/lib/typography'

/** Đổi mật khẩu của chính mình. Các phiên đăng nhập khác của tài khoản này bị thoát. */
export function PasswordSettings() {
  const [currentPassword, setCurrent] = useState('')
  const [newPassword, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  async function submit(event: FormEvent) {
    event.preventDefault(); setDone(false)
    if (!currentPassword) return setError('Bạn nhập mật khẩu hiện tại.')
    if (newPassword.length < 8) return setError('Mật khẩu mới cần từ 8 ký tự.')
    if (newPassword !== again) return setError('Hai lần nhập mật khẩu mới chưa giống nhau.')
    setBusy(true); setError('')
    try {
      await auth.changePassword({ currentPassword, newPassword })
      setCurrent(''); setNext(''); setAgain(''); setDone(true)
    } catch (err) { setError(err instanceof Error ? err.message : 'Chưa đổi được mật khẩu. Bạn thử lại nhé.') } finally { setBusy(false) }
  }
  return <form onSubmit={submit} className="flex max-w-sm flex-col gap-3">
    <h2 className={subTitle}>Đổi mật khẩu</h2>
    <FormField label="Mật khẩu hiện tại" secret="mật khẩu" autoComplete="current-password" value={currentPassword} onChange={setCurrent} />
    <FormField label="Mật khẩu mới" secret="mật khẩu mới" autoComplete="new-password" hint="Từ 8 ký tự." value={newPassword} onChange={setNext} />
    <FormField label="Nhập lại mật khẩu mới" secret="ô nhập lại" autoComplete="new-password" value={again} onChange={setAgain} />
    {error && <p role="alert" className="m-0 text-destructive">{error}</p>}
    {done && <p role="status" className="m-0">Đã đổi mật khẩu.</p>}
    <div><Button type="submit" disabled={busy}>{busy ? 'Đang đổi…' : 'Đổi mật khẩu'}</Button></div>
  </form>
}
