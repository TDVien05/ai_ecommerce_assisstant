import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { toast } from 'sonner'
import { toastDone } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { shopApi, type ShopSettings } from '@/lib/shop'
import { messengerConfigApi, type MessengerConnection } from '@/lib/shop/messenger'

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
    <label className="flex flex-col gap-2">Mã ngân hàng<Input value={shop.bankCode ?? ''} onChange={(e) => setShop({ ...shop, bankCode: e.target.value || null })} /></label>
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
  </div>
}
