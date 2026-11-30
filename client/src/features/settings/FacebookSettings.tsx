import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { messengerConfigApi, messengerTokenLabels, messengerWebhookLabels, type MessengerConnection } from '@/lib/shop/messenger'

/** Tab "Cấu hình Facebook": connect or disconnect the shop's Messenger Page. */
export function FacebookSettings() {
  const [connection, setConnection] = useState<MessengerConnection | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  const [pageId, setPageId] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [ownerPassword, setOwnerPassword] = useState('')

  useEffect(() => {
    const request = new AbortController()
    messengerConfigApi.get(request.signal)
      .then((result) => { if (!request.signal.aborted) setConnection(result.messenger) })
      .catch((err: unknown) => {
        if (!request.signal.aborted) setError(err instanceof Error ? err.message : 'Không tải được kết nối Messenger.')
      })
    return () => request.abort()
  }, [reload])

  async function update(action: 'connect' | 'disconnect') {
    setBusy(true); setError('')
    try {
      const result = action === 'connect'
        ? await messengerConfigApi.set({ pageId: pageId.trim(), accessToken: accessToken.trim(), password: ownerPassword })
        : await messengerConfigApi.disconnect(ownerPassword)
      setConnection(result.messenger)
      setPageId(''); setAccessToken('')
      if (action === 'disconnect' && result.messenger.webhookWarning) setError(result.messenger.webhookWarning)
      toast.success(action === 'connect' ? 'Đã lưu kết nối Messenger.' : 'Đã gỡ kết nối Messenger.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không cập nhật được kết nối Messenger.')
    } finally {
      setOwnerPassword(''); setBusy(false)
    }
  }

  async function retryWebhook() {
    setBusy(true)
    setError('')
    try {
      const result = await messengerConfigApi.retryWebhook()
      setConnection(result.messenger)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa đăng ký được webhook. Bạn thử lại sau.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="flex max-w-xl flex-col gap-4 border border-border p-4" aria-labelledby="messenger-settings-title">
    <h2 id="messenger-settings-title" className="m-0 text-base font-semibold">Kết nối Trang Facebook</h2>
    {!connection && !error && <p role="status" className="m-0 text-sm text-muted-foreground">Đang tải kết nối Messenger…</p>}
    {connection && (
      <>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm" role="status">
          <span>{connection.saved ? 'Đã lưu kết nối Messenger' : 'Chưa kết nối Messenger'}</span>
          {connection.pageIdMask && <span className="text-muted-foreground">Page ID {connection.pageIdMask}</span>}
          {connection.tokenMask && <span className="text-muted-foreground">Mã truy cập {connection.tokenMask}</span>}
        </div>
        {connection.saved && <div className="flex flex-col gap-2 text-sm" role="status">
          <span>{messengerTokenLabels[connection.tokenStatus]}</span>
          <span>{messengerWebhookLabels[connection.webhookStatus]}</span>
          {connection.webhookWarning && <p className="m-0 text-risk-high">{connection.webhookWarning}</p>}
          {connection.tokenStatus === 'valid' && connection.webhookStatus !== 'registered' && (
            <Button className="self-start" type="button" variant="outline" disabled={busy} onClick={() => void retryWebhook()}>Thử đăng ký webhook</Button>
          )}
        </div>}
        {!connection.canConfigure && <p className="m-0 text-sm text-muted-foreground">Kết nối Messenger dành cho cửa hàng đã đăng ký.</p>}
        {connection.canConfigure && (
          <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void update('connect') }}>
            {!connection.encryptionConfigured && (
              <p role="alert" className="m-0 text-sm text-risk-high">Máy chủ chưa có APP_ENCRYPTION_KEY để lưu mã truy cập Messenger.</p>
            )}
            {connection.encryptionConfigured && connection.hasToken && !connection.connected && (
              <p className="m-0 text-sm text-muted-foreground">Mã truy cập đã lưu chưa dùng được. Bạn nhập lại mã để kết nối.</p>
            )}
            <label className="flex flex-col gap-2 text-sm">
              Page ID
              <Input required inputMode="numeric" pattern="[0-9]{1,32}" value={pageId} onChange={(event) => setPageId(event.target.value)} disabled={!connection.encryptionConfigured || busy} />
            </label>
            <label className="flex flex-col gap-2 text-sm">
              Page access token
              <Input required type="password" autoComplete="off" maxLength={2048} value={accessToken} onChange={(event) => setAccessToken(event.target.value)} disabled={!connection.encryptionConfigured || busy} />
            </label>
            <label className="flex flex-col gap-2 text-sm">
              Nhập lại mật khẩu
              <Input required type="password" autoComplete="current-password" value={ownerPassword} onChange={(event) => setOwnerPassword(event.target.value)} disabled={busy} />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={busy || !connection.encryptionConfigured}>Lưu kết nối</Button>
              {(connection.hasToken || connection.pageIdMask) && (
                <Button type="button" variant="outline" disabled={busy || !ownerPassword} onClick={() => void update('disconnect')}>Gỡ kết nối</Button>
              )}
            </div>
          </form>
        )}
      </>
    )}
    {error && (
      <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="m-0 text-sm text-risk-high">{error}</p>
        {!connection && <Button type="button" variant="outline" onClick={() => { setError(''); setReload((value) => value + 1) }}>Thử lại</Button>}
      </div>
    )}
  </section>
}
