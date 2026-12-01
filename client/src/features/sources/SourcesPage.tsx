import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { sourcesApi, type Source } from '@/lib/sources'
import { messengerConfigApi, messengerTokenLabels, messengerWebhookLabels, type MessengerConnection } from '@/lib/shop/messenger'
import { subTitle } from '@/lib/typography'

const names = { bank: 'Ngân hàng', statement: 'Sao kê' }
const dateTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
})

export function SourcesPage({ allowMock }: { allowMock: boolean }) {
  const [messenger, setMessenger] = useState<MessengerConnection | null>(null)
  const [items, setItems] = useState<Source[]>([])
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [retrying, setRetrying] = useState(false)

  useEffect(() => {
    const request = new AbortController()
    messengerConfigApi.get(request.signal).then(({ messenger: connection }) => {
      if (!request.signal.aborted) setMessenger(connection)
    }).catch((err: unknown) => {
      if (!request.signal.aborted) {
        setError(err instanceof Error ? err.message : 'Không tải được trạng thái Messenger.')
      }
    })
    return () => request.abort()
  }, [reload])

  useEffect(() => {
    if (!allowMock) return
    let active = true
    sourcesApi.list().then((result) => {
      if (active) setItems(result.items)
    })
    return () => { active = false }
  }, [allowMock])

  async function retryWebhook() {
    setRetrying(true)
    setError('')
    try {
      const result = await messengerConfigApi.retryWebhook()
      setMessenger(result.messenger)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chưa đăng ký được webhook. Bạn thử lại sau.')
    } finally {
      setRetrying(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <section className="flex flex-wrap items-center gap-3 border border-border p-4" aria-labelledby="source-messenger">
        <h2 id="source-messenger" className={`m-0 ${subTitle}`}>Messenger</h2>
        {messenger && (
          <>
            <Badge variant="outline">{messenger.saved ? 'Đã lưu kết nối' : 'Chưa kết nối'}</Badge>
            {messenger.pageIdMask && <span className="text-sm text-muted-foreground">Page ID {messenger.pageIdMask}</span>}
            {messenger.saved && <span className="text-sm text-muted-foreground">
              {messenger.lastMessageAt ? <>Tin gần nhất <time dateTime={messenger.lastMessageAt}>{dateTime.format(new Date(messenger.lastMessageAt))}</time></> : 'Chưa nhận tin'}
            </span>}
            {messenger.saved && <div className="flex w-full flex-wrap items-center gap-3 text-sm" role="status">
              <span>{messengerTokenLabels[messenger.tokenStatus]}</span>
              <span>{messengerWebhookLabels[messenger.webhookStatus]}</span>
              {messenger.webhookWarning && <span className="text-risk-high">{messenger.webhookWarning}</span>}
              {messenger.tokenStatus === 'valid' && messenger.webhookStatus !== 'registered' && (
                <Button variant="outline" size="sm" disabled={retrying} onClick={() => void retryWebhook()}>Thử đăng ký webhook</Button>
              )}
            </div>}
          </>
        )}
        {!messenger && !error && <span role="status" className="text-sm text-muted-foreground">Đang tải trạng thái…</span>}
        {error && (
          <>
            <span role="alert" className="text-sm text-risk-high">{error}</span>
            <Button variant="outline" size="sm" onClick={() => { setError(''); setReload((value) => value + 1) }}>Thử lại</Button>
          </>
        )}
      </section>
      {allowMock && items.map(({ id, status, detail }) => id === 'messenger' ? null : (
        <div key={id} className="flex flex-wrap items-center gap-3 border border-border p-4">
          <b>{names[id]}</b><Badge variant="outline">{status === 'CONNECTED' ? 'Đã kết nối' : 'Chưa kết nối'}</Badge>
          <span className="text-muted-foreground">{detail}</span>
          <span className="text-xs text-muted-foreground">Dữ liệu mẫu</span>
        </div>
      ))}
    </div>
  )
}
