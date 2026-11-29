import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { FileText } from 'lucide-react'
import { toast } from 'sonner'
import { toastDone } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { shopApi, type ShopSettings } from '@/lib/shop'
import { messengerConfigApi, type MessengerConnection } from '@/lib/shop/messenger'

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

export function SettingsPage({ showShop }: { showShop: boolean }) {
  const [shop, setShop] = useState<ShopSettings | null>(null)
  const [saved, setSaved] = useState<ShopSettings | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [connection, setConnection] = useState<MessengerConnection | null>(null)
  const [messengerError, setMessengerError] = useState('')
  const [messengerBusy, setMessengerBusy] = useState(false)
  const [messengerReload, setMessengerReload] = useState(0)
  const [pageId, setPageId] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [ownerPassword, setOwnerPassword] = useState('')
  const [bankPassword, setBankPassword] = useState('')
  const [bankHelp, setBankHelp] = useState(false)
  const bankChanged = Boolean(shop && saved && (['bankCode', 'bankAccountNumber', 'bankAccountName'] as const).some((field) => (shop[field] ?? '') !== (saved[field] ?? '')))

  function load() { shopApi.get().then((result) => { setShop(result.shop); setSaved(result.shop); setError('') }).catch((err: unknown) => setError(err instanceof Error ? err.message : 'Không tải được cài đặt.')) }
  useEffect(() => { if (showShop) load() }, [showShop])
  useEffect(() => {
    const request = new AbortController()
    messengerConfigApi.get(request.signal).then((result) => {
      if (!request.signal.aborted) setConnection(result.messenger)
    }).catch((err: unknown) => {
      if (!request.signal.aborted) {
        setMessengerError(err instanceof Error ? err.message : 'Không tải được kết nối Messenger.')
      }
    })
    return () => request.abort()
  }, [messengerReload])
  async function submit(event: FormEvent) {
    event.preventDefault(); if (!shop || !saved) return
    const previous = saved; setBusy(true); setError('')
    try {
      const password = bankChanged ? bankPassword : undefined
      const result = await shopApi.update({ ...shop, ...(password ? { password } : {}) }); setShop(result.shop); setSaved(result.shop); setBankPassword('')
      toastDone('Đã lưu cài đặt cửa hàng.', () => { shopApi.update({ ...previous, ...(password ? { password } : {}) }).then((restored) => { setShop(restored.shop); setSaved(restored.shop) }).catch((err: unknown) => toast.error(err instanceof Error ? err.message : 'Không hoàn tác được.')) })
    } catch (err) { setError(err instanceof Error ? err.message : 'Không lưu được cài đặt.') } finally { setBusy(false) }
  }
  async function updateMessenger(action: 'connect' | 'disconnect') {
    setMessengerBusy(true)
    setMessengerError('')
    try {
      const result = action === 'connect'
        ? await messengerConfigApi.set({ pageId: pageId.trim(), accessToken: accessToken.trim(), password: ownerPassword })
        : await messengerConfigApi.disconnect(ownerPassword)
      setConnection(result.messenger)
      setPageId('')
      setAccessToken('')
      toast.success(action === 'connect' ? 'Đã lưu kết nối Messenger.' : 'Đã gỡ kết nối Messenger.')
    } catch (err) {
      setMessengerError(err instanceof Error ? err.message : 'Không cập nhật được kết nối Messenger.')
    } finally {
      setOwnerPassword('')
      setMessengerBusy(false)
    }
  }

  return <div className="flex max-w-xl flex-col gap-6">{showShop && <div>
    {error && <p role="alert">{error} <Button variant="outline" onClick={load}>Thử lại</Button></p>}
    {!shop && !error && <p>Đang tải cài đặt…</p>}
    {shop && <form className="flex flex-col gap-4" onSubmit={submit}>
    <label className="flex flex-col gap-2">Tên cửa hàng<Input required value={shop.name} onChange={(e) => setShop({ ...shop, name: e.target.value })} /></label>
    <label className="flex flex-col gap-2">Mã ngân hàng
      <span className="flex items-center gap-2">
        <Input value={shop.bankCode ?? ''} onChange={(e) => setShop({ ...shop, bankCode: e.target.value || null })} />
        <Button type="button" variant="ghost" size="icon" aria-label="Hướng dẫn điền mã ngân hàng" title="Hướng dẫn điền mã ngân hàng" onClick={() => setBankHelp(true)}>
          <FileText />
        </Button>
      </span>
    </label>
    <label className="flex flex-col gap-2">Số tài khoản<Input value={shop.bankAccountNumber ?? ''} onChange={(e) => setShop({ ...shop, bankAccountNumber: e.target.value || null })} /></label>
    <label className="flex flex-col gap-2">Tên chủ tài khoản<Input value={shop.bankAccountName ?? ''} onChange={(e) => setShop({ ...shop, bankAccountName: e.target.value || null })} /></label>
    {bankChanged && <label className="flex flex-col gap-2">Nhập lại mật khẩu để đổi tài khoản nhận tiền<Input required type="password" autoComplete="current-password" value={bankPassword} onChange={(e) => setBankPassword(e.target.value)} /></label>}
    <div><Button type="submit" disabled={busy}>Lưu cài đặt</Button></div>
    </form>}
  </div>}
    <section className="flex flex-col gap-4 border border-border p-4" aria-labelledby="messenger-settings-title">
      <h2 id="messenger-settings-title" className="m-0 text-base font-semibold">Kết nối Trang Facebook</h2>
      {!connection && !messengerError && <p role="status" className="m-0 text-sm text-muted-foreground">Đang tải kết nối Messenger…</p>}
      {connection && (
        <>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm" role="status">
            <span>{connection.connected ? 'Đã kết nối Messenger' : 'Chưa kết nối Messenger'}</span>
            {connection.pageIdMask && <span className="text-muted-foreground">Page ID {connection.pageIdMask}</span>}
            {connection.tokenMask && <span className="text-muted-foreground">Mã truy cập {connection.tokenMask}</span>}
          </div>
          {!connection.canConfigure && <p className="m-0 text-sm text-muted-foreground">Kết nối Messenger dành cho cửa hàng đã đăng ký.</p>}
          {connection.canConfigure && (
            <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void updateMessenger('connect') }}>
              {!connection.encryptionConfigured && (
                <p role="alert" className="m-0 text-sm text-risk-high">Máy chủ chưa có APP_ENCRYPTION_KEY để lưu mã truy cập Messenger.</p>
              )}
              {connection.encryptionConfigured && connection.hasToken && !connection.connected && (
                <p className="m-0 text-sm text-muted-foreground">Mã truy cập đã lưu chưa dùng được. Bạn nhập lại mã để kết nối.</p>
              )}
              <label className="flex flex-col gap-2 text-sm">
                Page ID
                <Input required inputMode="numeric" pattern="[0-9]{1,32}" value={pageId} onChange={(event) => setPageId(event.target.value)} disabled={!connection.encryptionConfigured || messengerBusy} />
              </label>
              <label className="flex flex-col gap-2 text-sm">
                Page access token
                <Input required type="password" autoComplete="off" maxLength={2048} value={accessToken} onChange={(event) => setAccessToken(event.target.value)} disabled={!connection.encryptionConfigured || messengerBusy} />
              </label>
              <label className="flex flex-col gap-2 text-sm">
                Nhập lại mật khẩu
                <Input required type="password" autoComplete="current-password" value={ownerPassword} onChange={(event) => setOwnerPassword(event.target.value)} disabled={messengerBusy} />
              </label>
              <div className="flex flex-wrap gap-2">
                <Button type="submit" disabled={messengerBusy || !connection.encryptionConfigured}>Lưu kết nối</Button>
                {(connection.hasToken || connection.pageIdMask) && (
                  <Button type="button" variant="outline" disabled={messengerBusy || !ownerPassword} onClick={() => void updateMessenger('disconnect')}>Gỡ kết nối</Button>
                )}
              </div>
            </form>
          )}
        </>
      )}
      {messengerError && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="m-0 text-sm text-risk-high">{messengerError}</p>
          {!connection && <Button type="button" variant="outline" onClick={() => { setMessengerError(''); setMessengerReload((value) => value + 1) }}>Thử lại</Button>}
        </div>
      )}
    </section>
    {bankHelp && (
      <Dialog open onOpenChange={(open) => !open && setBankHelp(false)}>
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
          <DialogFooter><Button type="button" onClick={() => setBankHelp(false)}>Đã hiểu</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    )}
  </div>
}
