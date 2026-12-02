import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { FormField } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { memoryApi } from '@/lib/ai/memory'
import type { AssistantMemory } from '@/lib/ai/types'
import { cta, subTitle } from '@/lib/typography'

const date = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' })

export function MemorySettings() {
  const [items, setItems] = useState<AssistantMemory[] | null>(null)
  const [content, setContent] = useState('')
  const [editing, setEditing] = useState<AssistantMemory | null>(null)
  const [target, setTarget] = useState<AssistantMemory | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [reload, setReload] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    memoryApi.list(controller.signal).then(({ memories }) => {
      if (!controller.signal.aborted) { setItems(memories); setLoadError('') }
    }).catch(() => {
      if (!controller.signal.aborted) setLoadError('Không tải được trí nhớ của trợ lý.')
    })
    return () => controller.abort()
  }, [reload])

  function resetForm() {
    setEditing(null)
    setContent('')
    setError('')
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy || !items) return
    setBusy(true); setError(''); setNotice('')
    try {
      const { memory } = await (editing ? memoryApi.update(editing.id, content) : memoryApi.create(content))
      setItems((current) => [memory, ...(current ?? []).filter(({ id }) => id !== memory.id)])
      resetForm()
      setNotice(editing ? 'Đã lưu thay đổi.' : 'Đã thêm mục trí nhớ.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được mục trí nhớ.')
    } finally { setBusy(false) }
  }

  async function remove() {
    if (!target || busy) return
    setBusy(true); setError(''); setNotice('')
    try {
      await memoryApi.remove(target.id)
      setItems((current) => (current ?? []).filter(({ id }) => id !== target.id))
      if (editing?.id === target.id) resetForm()
      setTarget(null)
      setNotice('Đã xóa mục trí nhớ.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xóa được mục trí nhớ.')
    } finally { setBusy(false) }
  }

  return <section className="flex max-w-2xl flex-col gap-4 border border-border p-5" aria-labelledby="assistant-memory-heading">
    <header>
      <h2 id="assistant-memory-heading" className={`m-0 ${subTitle}`}>Trí nhớ của trợ lý</h2>
      <p className="mt-1 text-sm text-muted-foreground">Sở thích và quy ước dùng chung cho các phiên của cửa hàng. Xóa phiên chat vẫn giữ các mục đã lưu ở đây.</p>
    </header>
    {loadError ? <div className="flex flex-wrap items-center gap-2">
      <p role="alert">{loadError}</p>
      <Button variant="outline" onClick={() => { setLoadError(''); setReload((value) => value + 1) }}>Thử lại</Button>
    </div> : !items && <p role="status">Đang tải trí nhớ…</p>}
    {items && memoryApi.enabled && <form className="flex flex-col gap-3" onSubmit={save}>
      <FormField label={editing ? 'Sửa nội dung' : 'Nội dung cần ghi nhớ'} value={content} onChange={setContent}
        required minLength={3} maxLength={300} disabled={busy} error={target ? undefined : error || undefined}
        hint="Tối đa 300 ký tự mỗi mục. Chỉ nhập sở thích hoặc quy ước của cửa hàng." />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" className={cta} disabled={busy}>{editing ? 'Lưu thay đổi' : 'Thêm mục trí nhớ'}</Button>
        {editing && <Button variant="outline" onClick={resetForm} disabled={busy}>Hủy sửa</Button>}
      </div>
    </form>}
    {notice && <p role="status" className="m-0 text-sm">{notice}</p>}
    {items?.length === 0 && <p className="m-0 border-t pt-3 text-sm text-muted-foreground">Chưa có mục trí nhớ nào.</p>}
    {Boolean(items?.length) && <ul className="m-0 list-none divide-y border-y p-0">
      {items?.map((memory) => <li key={memory.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 break-words">{memory.content}</p>
          <p className="m-0 text-xs text-muted-foreground">
            {memory.source === 'owner' ? 'Bạn đã thêm' : 'Trợ lý đề xuất, bạn đã duyệt'} · {date.format(new Date(memory.updatedAt))}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" disabled={busy} aria-label={`Sửa “${memory.content}”`} onClick={() => {
            setEditing(memory); setContent(memory.content); setError(''); setNotice('')
          }}>Sửa</Button>
          <Button variant="ghost" disabled={busy} aria-label={`Xóa “${memory.content}”`} onClick={() => { setError(''); setTarget(memory) }}>Xóa</Button>
        </div>
      </li>)}
    </ul>}
    <Dialog open={target !== null} onOpenChange={(open) => { if (!open && !busy) { setTarget(null); setError('') } }}>
      <DialogContent className="app-surface rounded-card" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Xóa mục trí nhớ?</DialogTitle>
          <DialogDescription>Trợ lý sẽ ngừng dùng nội dung “{target?.content}” trong các lượt sau.</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="m-0 text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => { setTarget(null); setError('') }}>Giữ lại</Button>
          <Button variant="destructive" disabled={busy} onClick={() => void remove()}>Xóa mục trí nhớ</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>
}
