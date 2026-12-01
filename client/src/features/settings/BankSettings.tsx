import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ChevronDown, FileText } from 'lucide-react'
import { toast } from 'sonner'
import { toastDone } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { shopApi, type ShopSettings as ShopData } from '@/lib/shop'
import { PaymentSettings } from './PaymentSettings'
import { cta, eyebrow, eyebrowMuted, subTitle } from '@/lib/typography'
import { FormField, type FieldStatus } from '@/components/flowy'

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

  const passwordStatus: FieldStatus | undefined = passwordState === 'checking' ? { tone: 'busy', text: 'Đang kiểm tra mật khẩu…' }
    : passwordState === 'ok' ? { tone: 'ok', text: 'Mật khẩu đúng.' }
      : passwordState === 'error' ? { tone: 'error', text: passwordError } : undefined

  return <div className="flex max-w-2xl flex-col gap-6">
    <form className="flex flex-col gap-6 border border-border p-5" onSubmit={submit} aria-labelledby="bank-settings-title">
      <header className="flex flex-col gap-1">
        <p className={`m-0 ${eyebrow}`}>Thanh toán</p>
        <h2 id="bank-settings-title" className={`m-0 ${subTitle}`}>Thông tin chuyển khoản</h2>
        <p className="m-0 text-sm text-muted-foreground">Khách quét mã QR hoặc chuyển khoản vào tài khoản này.</p>
      </header>
      {error && <div role="alert" className="flex flex-wrap items-center gap-2 border border-risk-high p-3 text-sm text-risk-high"><p className="m-0">{error}</p><Button type="button" variant="outline" onClick={load}>Thử lại</Button></div>}
      {!shop && !error && <p role="status" className="m-0 text-sm text-muted-foreground">Đang tải cài đặt…</p>}
      {shop && <>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <span id="bank-label" className="text-sm font-medium">Ngân hàng nhận tiền</span>
            <div className="flex items-center gap-2">
              <div ref={bankRef} className="relative min-w-0 flex-1">
                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-between font-normal"
                  aria-haspopup="listbox"
                  aria-expanded={bankOpen}
                  aria-labelledby="bank-label bank-value"
                  onClick={() => setBankOpen((open) => !open)}
                >
                  <span id="bank-value" className="truncate">{bankLabel}</span>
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
            </div>
            <p className="m-0 text-xs text-muted-foreground">Mã ngân hàng dùng để tạo ảnh VietQR cho khách quét.</p>
          </div>
          {customBank && (
            <FormField label="Mã ngân hàng" value={shop.bankCode ?? ''} placeholder="Ví dụ MB, VCB hoặc 970422" onChange={(value) => setShop({ ...shop, bankCode: value || null })} />
          )}
          <FormField label="Số tài khoản" inputMode="numeric" autoComplete="off" value={shop.bankAccountNumber ?? ''}
            hint="Chỉ nhập chữ số, không có khoảng trắng." onChange={(value) => setShop({ ...shop, bankAccountNumber: value || null })} />
          <FormField label="Tên chủ tài khoản" autoComplete="off" value={shop.bankAccountName ?? ''}
            hint="Đúng tên ở ngân hàng, thường viết hoa không dấu." onChange={(value) => setShop({ ...shop, bankAccountName: value || null })} />
        </div>
        <div className="flex flex-col gap-4 border-t border-border pt-6">
          <FormField
            label="Nhập mật khẩu để xác nhận thay đổi"
            secret="mật khẩu"
            required
            autoComplete="current-password"
            value={bankPassword}
            hint="Đổi tài khoản nhận tiền cần xác nhận bằng mật khẩu."
            status={passwordStatus}
            onChange={(value) => { setBankPassword(value); setPasswordState('idle'); setPasswordError('') }}
            onBlur={() => void verifyPassword()}
            onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void verifyPassword() } }}
          />
          <div><Button type="submit" size="lg" className={cta} disabled={busy || passwordState !== 'ok'}>Lưu cấu hình ngân hàng</Button></div>
        </div>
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
              <p className={`m-0 mb-2 ${eyebrowMuted}`}>Ngân hàng trong danh sách</p>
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
