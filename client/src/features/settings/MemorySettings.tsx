import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { memoryApi } from '@/lib/ai/memory'
import type { AssistantMemory } from '@/lib/ai/types'
import { cta, subTitle } from '@/lib/typography'

const date = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Ho_Chi_Minh' })

const MIN_LENGTH = 3
const MAX_LENGTH = 300
const MAX_ITEMS = 30

/** Mỗi dòng là một mục; số thứ tự hoặc gạch đầu dòng khi dán vào được bỏ đi. */
const toEntries = (text: string) => text.split('\n').map((line) => line.replace(/^\s*(?:\d{1,2}[.)]|[-•*])\s+/u, '').trim()).filter(Boolean)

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
  const field = useRef<HTMLTextAreaElement>(null)
  // Khi sửa, cả ô là một mục: xuống dòng được gộp thành khoảng trắng.
  const entries = editing ? [content.replace(/\s*\n\s*/gu, ' ').trim()].filter(Boolean) : toEntries(content)
  const longest = Math.max(0, ...entries.map((entry) => entry.length))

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

  function invalidReason() {
    if (!entries.length) return 'Nhập nội dung cần ghi nhớ.'
    const index = entries.findIndex((entry) => entry.length < MIN_LENGTH || entry.length > MAX_LENGTH)
    if (index >= 0) {
      const name = entries.length > 1 ? `Dòng ${index + 1}` : 'Nội dung'
      return `${name} dài ${entries[index].length} ký tự. Mỗi mục cần từ ${MIN_LENGTH} đến ${MAX_LENGTH} ký tự.`
    }
    const free = MAX_ITEMS - (items?.length ?? 0)
    if (!editing && entries.length > free) return `Chỉ còn chỗ cho ${Math.max(0, free)} mục. Bớt dòng hoặc xóa mục cũ.`
    return ''
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    if (busy || !items) return
    const invalid = invalidReason()
    if (invalid) { setError(invalid); setNotice(''); field.current?.focus(); return }
    setBusy(true); setError(''); setNotice('')
    let saved = 0
    try {
      for (const entry of entries) {
        const { memory } = await (editing ? memoryApi.update(editing.id, entry) : memoryApi.create(entry))
        setItems((current) => [memory, ...(current ?? []).filter(({ id }) => id !== memory.id)])
        saved += 1
      }
      resetForm()
      setNotice(editing ? 'Đã lưu thay đổi.' : `Đã thêm ${saved} mục trí nhớ.`)
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'Không lưu được mục trí nhớ.'
      // Giữ lại các dòng chưa lưu để sửa rồi gửi tiếp.
      if (!editing) setContent(entries.slice(saved).join('\n'))
      setError(entries.length > 1 ? `Đã thêm ${saved} mục. Dòng tiếp theo chưa lưu được: ${reason}` : reason)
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
      <div className="flex flex-col gap-1.5">
        <label htmlFor="memory-content" className="text-sm font-medium">{editing ? 'Sửa nội dung' : 'Nội dung cần ghi nhớ'}</label>
        <textarea
          ref={field}
          id="memory-content"
          rows={editing ? 3 : 5}
          value={content}
          disabled={busy}
          aria-invalid={(!target && error) || longest > MAX_LENGTH ? true : undefined}
          aria-describedby={`memory-hint memory-count${!target && error ? ' memory-error' : ''}`}
          placeholder={editing ? undefined : 'Ví dụ: Khi báo cáo, nêu kết luận trước.'}
          onChange={(event) => { setContent(event.target.value); setError('') }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }}
          className="max-h-80 w-full resize-y rounded-control border border-input bg-background p-3 text-base leading-6 [field-sizing:content] min-h-28 placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50 aria-invalid:border-destructive md:text-sm"
        />
        <p id="memory-hint" className="m-0 text-xs text-muted-foreground">
          {editing ? 'Chỉ nhập sở thích hoặc quy ước của cửa hàng.' : 'Mỗi dòng là một mục. Chỉ nhập sở thích hoặc quy ước của cửa hàng.'} Nhấn Ctrl + Enter để lưu.
        </p>
        <p id="memory-count" className={`m-0 text-xs tabular-nums ${longest > MAX_LENGTH ? 'text-risk-high' : 'text-muted-foreground'}`}>
          {entries.length > 1 ? `${entries.length} mục · dòng dài nhất ${longest}/${MAX_LENGTH} ký tự` : `${longest}/${MAX_LENGTH} ký tự`}
          {' · '}đã lưu {items.length}/{MAX_ITEMS} mục
        </p>
        {!target && error && <p id="memory-error" role="alert" className="m-0 text-xs text-risk-high">{error}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="lg" className={cta} disabled={busy}>{editing ? 'Lưu thay đổi' : entries.length > 1 ? `Thêm ${entries.length} mục trí nhớ` : 'Thêm mục trí nhớ'}</Button>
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
            // Ô nhập nằm trên danh sách: đưa tiêu điểm về đó để sửa ngay.
            requestAnimationFrame(() => field.current?.focus())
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
