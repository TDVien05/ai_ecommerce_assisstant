import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { messengerConfigApi, messengerTokenLabels, messengerWebhookLabels, type MessengerConnection, type MessengerReplyMode, type OrderingRequirement } from '@/lib/shop/messenger'

const requirementLabels: Record<OrderingRequirement, string> = {
  bank: 'tài khoản nhận tiền (tab Cấu hình ngân hàng)',
  dispatch_province: 'tỉnh, thành phố gửi hàng (tab Cấu hình cửa hàng)',
  sepay: 'secret webhook SePay (tab Cấu hình ngân hàng)',
}

/** Tab "Cấu hình Facebook": connect or disconnect the shop's Messenger Page. */
export function FacebookSettings() {
  const [connection, setConnection] = useState<MessengerConnection | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  const [pageId, setPageId] = useState('')
  const [accessToken, setAccessToken] = useState('')
  const [ownerPassword, setOwnerPassword] = useState('')
  const [replyMode, setReplyMode] = useState<MessengerReplyMode | null>(null)
  const [modeDraft, setModeDraft] = useState<Pick<MessengerReplyMode, 'autoSend' | 'autoSendPayment' | 'autoOrder'> | null>(null)
  const [modePassword, setModePassword] = useState('')
  const [modeError, setModeError] = useState('')
  const [modeBusy, setModeBusy] = useState(false)
  const [modeReload, setModeReload] = useState(0)
  const mode = modeDraft ?? replyMode
  const needsModePassword = Boolean(mode && replyMode && (
    (mode.autoSend && !replyMode.autoSend) || (mode.autoSendPayment && !replyMode.autoSendPayment)
    || (mode.autoOrder && !replyMode.autoOrder)
  ))
  const hasModeChanges = mode && replyMode && (mode.autoSend !== replyMode.autoSend
    || mode.autoSendPayment !== replyMode.autoSendPayment || mode.autoOrder !== replyMode.autoOrder)
  const changeMode = (patch: Partial<Pick<MessengerReplyMode, 'autoSend' | 'autoSendPayment' | 'autoOrder'>>) => {
    if (mode) setModeDraft({ autoSend: mode.autoSend, autoSendPayment: mode.autoSendPayment, autoOrder: mode.autoOrder, ...patch })
  }

  useEffect(() => {
    const request = new AbortController()
    messengerConfigApi.get(request.signal)
      .then((result) => { if (!request.signal.aborted) setConnection(result.messenger) })
      .catch((err: unknown) => {
        if (!request.signal.aborted) setError(err instanceof Error ? err.message : 'Không tải được kết nối Messenger.')
      })
    return () => request.abort()
  }, [reload])

  useEffect(() => {
    const request = new AbortController()
    messengerConfigApi.getReplyMode(request.signal)
      .then(({ replyMode: saved }) => { if (!request.signal.aborted) setReplyMode(saved) })
      .catch((err: unknown) => {
        if (!request.signal.aborted) setModeError(err instanceof Error ? err.message : 'Không tải được chế độ trả lời Messenger.')
      })
    return () => request.abort()
  }, [modeReload])

  async function saveReplyMode() {
    if (!mode || !hasModeChanges || modeBusy) return
    setModeBusy(true)
    setModeError('')
    try {
      const { replyMode: saved } = await messengerConfigApi.saveReplyMode({
        autoSend: mode.autoSend, autoSendPayment: mode.autoSendPayment, autoOrder: mode.autoOrder,
        ...(needsModePassword && { password: modePassword }),
      })
      setReplyMode(saved)
      setModeDraft(null)
      toast.success('Đã lưu chế độ trả lời Messenger.')
    } catch (err) {
      setModeError(err instanceof Error ? err.message : 'Không lưu được chế độ trả lời Messenger.')
    } finally {
      setModePassword('')
      setModeBusy(false)
    }
  }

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
    <section className="flex flex-col gap-3 border-t border-border pt-4" aria-labelledby="messenger-reply-mode">
      <h3 id="messenger-reply-mode" className="m-0 text-sm font-semibold">Chế độ trả lời</h3>
      {!replyMode && !modeError && <p role="status" className="m-0 text-sm text-muted-foreground">Đang tải chế độ trả lời…</p>}
      {replyMode && !replyMode.canConfigure && <p className="m-0 text-sm text-muted-foreground">Cửa hàng dùng thử luôn duyệt trước khi gửi.</p>}
      {replyMode?.canConfigure && mode && (
        <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); void saveReplyMode() }}>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Chế độ gửi tin">
            <Button type="button" variant={mode.autoSend ? 'outline' : 'default'} aria-pressed={!mode.autoSend} disabled={modeBusy}
              onClick={() => { changeMode({ autoSend: false, autoSendPayment: false }); setModePassword('') }}>Duyệt trước khi gửi</Button>
            <Button type="button" variant={mode.autoSend ? 'default' : 'outline'} aria-pressed={mode.autoSend} disabled={modeBusy}
              onClick={() => changeMode({ autoSend: true })}>Tự gửi</Button>
          </div>
          {!replyMode.serverEnabled && <p className="m-0 text-sm text-muted-foreground">Máy chủ đang tắt tự gửi. Tin nhắn vẫn chờ duyệt.</p>}
          {mode.autoSend && <>
            <p className="m-0 text-sm text-muted-foreground">Bot có thể gửi tin đủ điều kiện ngay. Tin đã gửi không thu hồi được.</p>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-primary" checked={mode.autoSendPayment} disabled={modeBusy || !replyMode.autoSend}
                onChange={(event) => changeMode({ autoSendPayment: event.target.checked })} />
              Tự gửi cả tin thanh toán
            </label>
          </>}
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" className="size-4 accent-primary" checked={mode.autoOrder} aria-describedby="auto-order-help"
                disabled={modeBusy || (!mode.autoOrder && replyMode.orderingMissing.length > 0)}
                onChange={(event) => changeMode({ autoOrder: event.target.checked })} />
              Tự động tạo đơn
            </label>
            <p id="auto-order-help" className="m-0 text-sm text-muted-foreground">
              Bật: khi khách đồng ý với báo giá, bot tạo đơn và gửi mã QR ngay, không phụ thuộc hai lựa chọn gửi tin ở trên. Tắt: đơn chờ bạn xác nhận trong Bot Messenger, khách chưa nhận tin nào cho đến lúc đó.
            </p>
            {!replyMode.orderingServerEnabled && <p className="m-0 text-sm text-muted-foreground">Máy chủ đang tắt đặt hàng qua bot, nên bot chưa nhận đơn ở cả hai chế độ.</p>}
            {replyMode.orderingMissing.length > 0 && <p className="m-0 text-sm text-muted-foreground">
              Để bot nhận đơn, bạn còn thiếu {replyMode.orderingMissing.map((item) => requirementLabels[item]).join(', ')}.
            </p>}
          </div>
          {needsModePassword && <label className="flex flex-col gap-2 text-sm">
            Mật khẩu để bật tự gửi hoặc tự tạo đơn
            <Input required type="password" autoComplete="current-password" value={modePassword} disabled={modeBusy}
              onChange={(event) => setModePassword(event.target.value)} />
          </label>}
          <Button className="self-start" type="submit" disabled={modeBusy || !hasModeChanges || (needsModePassword && !modePassword)}>Lưu chế độ trả lời</Button>
        </form>
      )}
      {modeError && <div className="flex flex-wrap items-center gap-2">
        <p role="alert" className="m-0 text-sm text-risk-high">{modeError}</p>
        {!replyMode && <Button type="button" variant="outline" onClick={() => { setModeError(''); setModeReload((value) => value + 1) }}>Tải lại chế độ trả lời</Button>}
      </div>}
    </section>
  </section>
}
