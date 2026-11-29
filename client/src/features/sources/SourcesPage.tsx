import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { sourcesApi, type Source } from '@/lib/sources'
import { messengerConfigApi, type MessengerConnection } from '@/lib/shop/messenger'

const names = { bank: 'Ngân hàng', statement: 'Sao kê' }
const dateTime = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
})

export function SourcesPage({ allowMock }: { allowMock: boolean }) {
  const [messenger, setMessenger] = useState<MessengerConnection | null>(null)
  const [items, setItems] = useState<Source[]>([])
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)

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

  return (
    <div className="flex flex-col gap-3">
      <section className="flex flex-wrap items-center gap-3 border border-border p-4" aria-labelledby="source-messenger">
        <h2 id="source-messenger" className="m-0 text-base font-semibold">Messenger</h2>
        {messenger && (
          <>
            <Badge variant="outline">{messenger.connected ? 'Đã kết nối' : 'Chưa kết nối'}</Badge>
            {messenger.pageIdMask && <span className="text-sm text-muted-foreground">Page ID {messenger.pageIdMask}</span>}
            {messenger.connected && <span className="text-sm text-muted-foreground">
              {messenger.lastMessageAt ? <>Tin gần nhất <time dateTime={messenger.lastMessageAt}>{dateTime.format(new Date(messenger.lastMessageAt))}</time></> : 'Chưa nhận tin'}
            </span>}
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
