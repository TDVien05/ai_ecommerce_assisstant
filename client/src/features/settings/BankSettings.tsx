import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { FileText } from 'lucide-react'
import { toast } from 'sonner'
import { toastDone } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { shopApi, type ShopSettings as ShopData } from '@/lib/shop'
import { PaymentSettings } from './PaymentSettings'

const BANK_CODE_EXAMPLES = [
  ['MB Bank', 'MB · 970422'],
  ['Vietcombank', 'VCB · 970436'],
  ['VietinBank', 'ICB · 970415'],
  ['BIDV', 'BIDV · 970418'],
  ['Techcombank', 'TCB · 970407'],
  ['ACB', 'ACB · 970416'],
  ['VPBank', 'VPB · 970432'],
  ['TPBank', 'TPB · 970423'],
  ['Sacombank', 'STB · 970403'],
  ['VIB', 'VIB · 970441'],
]

/** Tab "Cấu hình ngân hàng": the receiving account plus the SePay webhook secret. */
export function BankSettings() {
  const [shop, setShop] = useState<ShopData | null>(null)
  const [saved, setSaved] = useState<ShopData | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [bankPassword, setBankPassword] = useState('')
  const [passwordState, setPasswordState] = useState<'idle' | 'checking' | 'ok' | 'error'>('idle')
  const [passwordError, setPasswordError] = useState('')
  const [helpOpen, setHelpOpen] = useState(false)

  async function verifyPassword() {
    if (!bankPassword.trim()) { setPasswordState('idle'); setPasswordError(''); return }
    setPasswordState('checking'); setPasswordError('')
    try {
      await shopApi.verifyPassword(bankPassword)
      setPasswordState('ok')
    } catch (err) {
      setPasswordState('error')
      setPasswordError(err instanceof Error ? err.message : 'Mật khẩu không đúng.')
    }
  }

  function load() {
    shopApi.get()
      .then((result) => { setShop(result.shop); setSaved(result.shop); setError('') })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Không tải được cài đặt.'))
  }
  useEffect(() => { load() }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!shop || !saved) return
    if (passwordState !== 'ok') { setError('Nhập đúng mật khẩu để xác nhận thay đổi.'); return }
    const previous = saved
    const password = bankPassword
    setBusy(true); setError('')
    try {
      const result = await shopApi.update({
        bankCode: shop.bankCode,
        bankAccountNumber: shop.bankAccountNumber,
        bankAccountName: shop.bankAccountName,
        password,
      })
      setShop(result.shop); setSaved(result.shop); setBankPassword(''); setPasswordState('idle')
      toastDone('Đã lưu cấu hình ngân hàng.', () => {
        shopApi.update({
          bankCode: previous.bankCode,
          bankAccountNumber: previous.bankAccountNumber,
          bankAccountName: previous.bankAccountName,
          password,
        })
          .then((restored) => { setShop(restored.shop); setSaved(restored.shop) })
          .catch((err: unknown) => toast.error(err instanceof Error ? err.message : 'Không hoàn tác được.'))
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được cấu hình ngân hàng.')
    } finally { setBusy(false) }
  }

  return <div className="flex max-w-xl flex-col gap-6">
    <form className="flex flex-col gap-4" onSubmit={submit}>
      {error && <p role="alert">{error} <Button type="button" variant="outline" onClick={load}>Thử lại</Button></p>}
      {!shop && !error && <p>Đang tải cài đặt…</p>}
      {shop && <>
        <label className="flex flex-col gap-2">Mã ngân hàng
          <span className="flex items-center gap-2">
            <Input value={shop.bankCode ?? ''} onChange={(event) => setShop({ ...shop, bankCode: event.target.value || null })} />
            <Button type="button" variant="ghost" size="icon" aria-label="Hướng dẫn điền mã ngân hàng" title="Hướng dẫn điền mã ngân hàng" onClick={() => setHelpOpen(true)}>
              <FileText />
            </Button>
          </span>
        </label>
        <label className="flex flex-col gap-2">Số tài khoản<Input value={shop.bankAccountNumber ?? ''} onChange={(event) => setShop({ ...shop, bankAccountNumber: event.target.value || null })} /></label>
        <label className="flex flex-col gap-2">Tên chủ tài khoản<Input value={shop.bankAccountName ?? ''} onChange={(event) => setShop({ ...shop, bankAccountName: event.target.value || null })} /></label>
        <label className="flex flex-col gap-2">Nhập mật khẩu để xác nhận thay đổi
          <Input
            required
            type="password"
            autoComplete="current-password"
            value={bankPassword}
            onChange={(event) => { setBankPassword(event.target.value); setPasswordState('idle'); setPasswordError('') }}
            onBlur={() => void verifyPassword()}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void verifyPassword() } }}
          />
          {passwordState === 'checking' && <span className="text-xs text-muted-foreground">Đang kiểm tra mật khẩu…</span>}
          {passwordState === 'ok' && <span className="text-xs text-risk-low">Mật khẩu đúng.</span>}
          {passwordState === 'error' && <span role="alert" className="text-xs text-risk-high">{passwordError}</span>}
        </label>
        <div><Button type="submit" disabled={busy || passwordState !== 'ok'}>Lưu cấu hình ngân hàng</Button></div>
      </>}
    </form>

    <PaymentSettings />

    {helpOpen && (
      <Dialog open onOpenChange={(open) => !open && setHelpOpen(false)}>
        <DialogContent showCloseButton={false} className="app-surface max-h-[85dvh] overflow-y-auto rounded-card shadow-overlay sm:max-w-md">
          <DialogHeader><DialogTitle>Hướng dẫn điền mã ngân hàng</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-3 text-sm">
            <p className="m-0">Mã ngân hàng là mã viết tắt hoặc mã BIN của ngân hàng nhận tiền. Hệ thống dùng mã này để tạo ảnh VietQR cho khách quét.</p>
            <div className="border border-border p-3">
              <p className="m-0 mb-2 text-[11px] uppercase tracking-wide text-muted-foreground">Mã thường dùng</p>
              <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-1 p-0">
                {BANK_CODE_EXAMPLES.map(([bank, code]) => (
                  <li key={bank} className="flex justify-between gap-2">
                    <span>{bank}</span>
                    <span className="tabular-nums text-muted-foreground">{code}</span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="m-0 text-muted-foreground">Nhập mã viết tắt hoặc BIN đều được. Sai mã thì ảnh QR sẽ không quét được.</p>
            <p className="m-0 text-xs text-muted-foreground">Danh sách đầy đủ có trên vietqr.io hoặc tại ngân hàng của bạn.</p>
          </div>
          <DialogFooter><Button type="button" onClick={() => setHelpOpen(false)}>Đã hiểu</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    )}
  </div>
}
