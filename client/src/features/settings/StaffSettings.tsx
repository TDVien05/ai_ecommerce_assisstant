import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { FormField } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/features/auth/useAuth'
import { staffApi, type StaffMember } from '@/lib/staff'
import { subTitle } from '@/lib/typography'

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback)

/** Chủ cửa hàng tạo, khóa và đặt lại mật khẩu tài khoản nhân viên. */
export function StaffSettings() {
  const demo = useAuth().session?.shop.isDemo === true
  const [items, setItems] = useState<StaffMember[] | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [listError, setListError] = useState('')
  const [notice, setNotice] = useState('')
  const [resetting, setResetting] = useState<StaffMember | null>(null)

  const load = useCallback(() => {
    staffApi.list().then(({ items }) => { setItems(items); setListError('') }).catch((err: unknown) => setListError(message(err, 'Không tải được danh sách nhân viên.')))
  }, [])
  useEffect(load, [load])

  async function create(event: FormEvent) {
    event.preventDefault(); setNotice('')
    if (!name.trim() || !email.trim()) return setError('Bạn nhập tên và email của nhân viên.')
    if (password.length < 8) return setError('Mật khẩu ban đầu cần từ 8 ký tự.')
    setBusy(true); setError('')
    try {
      const { item } = await staffApi.create({ name: name.trim(), email: email.trim(), password })
      setName(''); setEmail(''); setPassword(''); setNotice(`Đã tạo tài khoản ${item.email}. Bạn gửi mật khẩu ban đầu cho nhân viên và nhắc họ đổi.`); load()
    } catch (err) { setError(message(err, 'Chưa tạo được tài khoản. Bạn thử lại nhé.')) } finally { setBusy(false) }
  }
  async function toggle(member: StaffMember) {
    setBusy(true); setListError(''); setNotice('')
    try {
      await staffApi.setDisabled(member.id, !member.disabled)
      setNotice(member.disabled ? `Đã mở khóa ${member.email}.` : `Đã khóa ${member.email}. Tài khoản này bị thoát ngay.`); load()
    } catch (err) { setListError(message(err, 'Chưa đổi được trạng thái. Bạn thử lại nhé.')) } finally { setBusy(false) }
  }

  return <div className="flex flex-col gap-5">
    <div className="flex flex-col gap-1">
      <h2 className={subTitle}>Tài khoản nhân viên</h2>
      <p className="m-0 text-sm text-muted-foreground">Nhân viên xem đơn, sản phẩm, cảnh báo và trả lời khách. Họ không xem được sổ thu chi, báo cáo, giá vốn, cài đặt cửa hàng và Chat trung tâm.</p>
    </div>
    {demo ? <p className="m-0">Cửa hàng dùng thử không tạo được tài khoản nhân viên.</p> : <form onSubmit={create} className="flex max-w-sm flex-col gap-3">
      <FormField label="Tên nhân viên" value={name} maxLength={120} onChange={setName} />
      <FormField label="Email đăng nhập" type="email" autoComplete="off" value={email} maxLength={254} onChange={setEmail} />
      <FormField label="Mật khẩu ban đầu" secret="mật khẩu" autoComplete="new-password" hint="Từ 8 ký tự." value={password} onChange={setPassword} />
      {error && <p role="alert" className="m-0 text-destructive">{error}</p>}
      <div><Button type="submit" disabled={busy}>Tạo tài khoản</Button></div>
    </form>}
    {notice && <p role="status" className="m-0">{notice}</p>}
    {listError && <p role="alert" className="m-0 text-destructive">{listError} <Button variant="outline" onClick={load}>Thử lại</Button></p>}
    {!items && !listError && <p role="status" className="m-0">Đang tải danh sách…</p>}
    {items?.length === 0 && <p className="m-0 text-muted-foreground">Chưa có nhân viên nào.</p>}
    {!!items?.length && <div className="overflow-x-auto border border-border"><Table>
      <TableHeader><TableRow><TableHead>Tên</TableHead><TableHead>Email</TableHead><TableHead>Trạng thái</TableHead><TableHead /></TableRow></TableHeader>
      <TableBody>{items.map((member) => <TableRow key={member.id}>
        <TableCell>{member.name}</TableCell>
        <TableCell>{member.email}</TableCell>
        <TableCell>{member.disabled ? 'Đã khóa' : 'Đang dùng'}</TableCell>
        <TableCell className="text-right">
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => setResetting(member)}>Đặt lại mật khẩu</Button>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => toggle(member)}>{member.disabled ? 'Mở khóa' : 'Khóa'}</Button>
        </TableCell>
      </TableRow>)}</TableBody>
    </Table></div>}
    {resetting && <ResetDialog member={resetting} onClose={() => setResetting(null)} onDone={() => { setNotice(`Đã đặt lại mật khẩu cho ${resetting.email}.`); setResetting(null) }} />}
  </div>
}

function ResetDialog({ member, onClose, onDone }: { member: StaffMember; onClose: () => void; onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(event: FormEvent) {
    event.preventDefault()
    if (password.length < 8) return setError('Mật khẩu mới cần từ 8 ký tự.')
    setBusy(true); setError('')
    try { await staffApi.resetPassword(member.id, password); onDone() }
    catch (err) { setError(message(err, 'Chưa đặt lại được mật khẩu. Bạn thử lại nhé.')); setBusy(false) }
  }
  return <Dialog open onOpenChange={(open) => !open && onClose()}><DialogContent showCloseButton={false} className="app-surface rounded-card shadow-overlay sm:max-w-sm">
    <DialogHeader><DialogTitle>Đặt lại mật khẩu</DialogTitle><DialogDescription>{member.email} sẽ bị thoát và phải đăng nhập bằng mật khẩu mới.</DialogDescription></DialogHeader>
    <form onSubmit={save} className="flex flex-col gap-3">
      <FormField label="Mật khẩu mới" secret="ô mật khẩu" autoComplete="new-password" hint="Từ 8 ký tự." value={password} onChange={setPassword} />
      {error && <p role="alert" className="m-0 text-destructive">{error}</p>}
      <DialogFooter><Button type="button" variant="outline" onClick={onClose}>Hủy</Button><Button type="submit" disabled={busy}>Đặt lại mật khẩu</Button></DialogFooter>
    </form>
  </DialogContent></Dialog>
}
