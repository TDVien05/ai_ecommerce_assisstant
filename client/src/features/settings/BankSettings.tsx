import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ChevronDown, FileText } from 'lucide-react'
import { toast } from 'sonner'
import { toastDone } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { shopApi, type ShopSettings as ShopData } from '@/lib/shop'
import { PaymentSettings } from './PaymentSettings'

const BANK_OPTIONS = [
  ['MB Bank', 'MB'],
  ['Vietcombank', 'VCB'],
  ['VietinBank', 'ICB'],
  ['BIDV', 'BIDV'],
  ['Techcombank', 'TCB'],
  ['ACB', 'ACB'],
  ['VPBank', 'VPB'],
  ['TPBank', 'TPB'],
  ['Sacombank', 'STB'],
  ['VIB', 'VIB'],
  ['MSB', 'MSB'],
  ['SHB', 'SHB'],
  ['Eximbank', 'EIB'],
  ['OCB', 'OCB'],
  ['HDBank', 'HDB'],
  ['LPBank', 'LPB'],
  ['Agribank', 'VBA'],
  ['ABBank', 'ABB'],
  ['Bac A Bank', 'BAB'],
  ['Kienlongbank', 'KLB'],
  ['NCB', 'NCB'],
  ['PGBank', 'PGB'],
  ['SCB', 'SCB'],
  ['Saigonbank', 'SGB'],
  ['VietABank', 'VAB'],
  ['DongA Bank', 'DAB'],
  ['PVcomBank', 'PVC'],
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
  const [customBank, setCustomBank] = useState(false)
  const [bankOpen, setBankOpen] = useState(false)
  const bankRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!bankOpen) return
    const onPointerDown = (event: MouseEvent) => {
      if (!bankRef.current?.contains(event.target as Node)) setBankOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') setBankOpen(false) }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [bankOpen])

  function chooseBank(value: string) {
    if (!shop) return
    setBankOpen(false)
    if (value === '__other__') {
      setCustomBank(true)
      setShop({ ...shop, bankCode: null })
    } else {
      setCustomBank(false)
      setShop({ ...shop, bankCode: value || null })
    }
  }

  const selectedBank = shop ? BANK_OPTIONS.find(([, code]) => code === shop.bankCode) : undefined
  const bankLabel = customBank ? 'Ngân hàng khác (nhập mã)' : selectedBank ? `${selectedBank[0]} (${selectedBank[1]})` : 'Chọn ngân hàng'

  function applyShop(next: ShopData) {
    setShop(next); setSaved(next)
    setCustomBank(Boolean(next.bankCode && !BANK_OPTIONS.some(([, code]) => code === next.bankCode)))
  }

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
      .then((result) => { applyShop(result.shop); setError('') })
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
      setCustomBank(Boolean(result.shop.bankCode && !BANK_OPTIONS.some(([, code]) => code === result.shop.bankCode)))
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
        <div className="flex flex-col gap-2">
          <span>Ngân hàng nhận tiền</span>
          <span className="flex items-center gap-2">
            <div ref={bankRef} className="relative min-w-0 flex-1">
              <Button
                type="button"
                variant="outline"
                className="w-full justify-between font-normal"
                aria-haspopup="listbox"
                aria-expanded={bankOpen}
                onClick={() => setBankOpen((open) => !open)}
              >
                <span className="truncate">{bankLabel}</span>
                <ChevronDown className="shrink-0 opacity-60" />
              </Button>
              {bankOpen && (
                <div role="listbox" aria-label="Danh sách ngân hàng" className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-border bg-popover text-popover-foreground shadow-overlay">
                  <button type="button" role="option" aria-selected={!shop.bankCode && !customBank} className="block w-full px-3 py-2 text-left text-sm hover:bg-accent" onClick={() => chooseBank('')}>Chọn ngân hàng</button>
                  {BANK_OPTIONS.map(([name, code]) => (
                    <button
                      key={code}
                      type="button"
                      role="option"
                      aria-selected={!customBank && shop.bankCode === code}
                      className={`block w-full px-3 py-2 text-left text-sm hover:bg-accent ${!customBank && shop.bankCode === code ? 'bg-accent' : ''}`}
                      onClick={() => chooseBank(code)}
                    >
                      {name} ({code})
                    </button>
                  ))}
                  <button type="button" role="option" aria-selected={customBank} className={`block w-full px-3 py-2 text-left text-sm hover:bg-accent ${customBank ? 'bg-accent' : ''}`} onClick={() => chooseBank('__other__')}>Ngân hàng khác (nhập mã)</button>
                </div>
              )}
            </div>
            <Button type="button" variant="ghost" size="icon" aria-label="Hướng dẫn chọn ngân hàng" title="Hướng dẫn chọn ngân hàng" onClick={() => setHelpOpen(true)}>
              <FileText />
            </Button>
          </span>
        </div>
        {customBank && (
          <label className="flex flex-col gap-2">Mã ngân hàng
            <Input value={shop.bankCode ?? ''} placeholder="Ví dụ MB, VCB hoặc 970422" onChange={(event) => setShop({ ...shop, bankCode: event.target.value || null })} />
          </label>
        )}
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
          <DialogHeader><DialogTitle>Hướng dẫn chọn ngân hàng</DialogTitle></DialogHeader>
          <div className="flex flex-col gap-3 text-sm">
            <p className="m-0">Chọn ngân hàng nhận tiền trong danh sách. Nếu không thấy, chọn “Ngân hàng khác (nhập mã)” rồi nhập mã viết tắt hoặc BIN. Hệ thống dùng mã này để tạo ảnh VietQR cho khách quét.</p>
            <div className="border border-border p-3">
              <p className="m-0 mb-2 text-[11px] uppercase tracking-wide text-muted-foreground">Ngân hàng trong danh sách</p>
              <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-1 p-0">
                {BANK_OPTIONS.map(([bank, code]) => (
                  <li key={code} className="flex justify-between gap-2">
                    <span>{bank}</span>
                    <span className="tabular-nums text-muted-foreground">{code}</span>
                  </li>
                ))}
              </ul>
            </div>
            <p className="m-0 text-muted-foreground">Chọn sai ngân hàng thì ảnh QR sẽ không quét được. BIN 6 số (ví dụ MB là 970422) cũng dùng được.</p>
            <p className="m-0 text-xs text-muted-foreground">Danh sách đầy đủ có trên vietqr.io hoặc tại ngân hàng của bạn.</p>
          </div>
          <DialogFooter><Button type="button" onClick={() => setHelpOpen(false)}>Đã hiểu</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    )}
  </div>
}
