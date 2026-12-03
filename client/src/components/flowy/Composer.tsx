import { useRef, useState } from 'react'
import { ArrowUp, Paperclip } from 'lucide-react'

type ComposerProps = {
  onSubmit: (text: string, files: File[]) => void | boolean | Promise<void | boolean>
  /** Tối đa 3 câu gợi ý, viết như lời người dùng sẽ nói. Ẩn khi đang gõ. */
  suggestions?: string[]
  placeholder?: string
  disabled?: boolean
}

/** Ô chat ở đáy khung chat. Enter để gửi, Shift+Enter xuống dòng. */
export function Composer({
  onSubmit,
  suggestions = [],
  placeholder = 'Nhắn cho AI: giao việc mới, hỏi lãi lỗ, kiểm tra đơn...',
  disabled,
}: ComposerProps) {
  const [text, setText] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [sending, setSending] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const sendingRef = useRef(false)

  const send = async (value = text) => {
    if (disabled || sendingRef.current || (!value.trim() && files.length === 0)) return
    sendingRef.current = true
    setSending(true)
    const sentFiles = files
    try {
      const accepted = await onSubmit(value.trim(), sentFiles)
      if (accepted !== false) {
        setText((current) => current === value ? '' : current)
        setFiles((current) => current === sentFiles ? [] : current)
      }
    } finally { sendingRef.current = false; setSending(false) }
  }

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-2">
      {suggestions.length > 0 && !text && (
        <div className="flex gap-1.5 overflow-x-auto sm:flex-wrap">
          {suggestions.slice(0, 3).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => s === 'Nhập sao kê' ? fileRef.current?.click() : void send(s)}
              disabled={disabled || sending}
              className="h-9 shrink-0 cursor-pointer rounded-control border bg-app-surface px-3 text-[13px] shadow-card hover:border-brand"
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <div className="flex items-end gap-1.5 rounded-card border border-input bg-app-surface py-1.5 pr-1.5 pl-1 sm:py-2.5 sm:pr-2.5 sm:pl-2 shadow-card focus-within:border-foreground focus-within:ring-1 focus-within:ring-foreground">
        <input
          ref={fileRef}
          type="file"
          hidden
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
        />
        <button
          type="button"
          aria-label="Đính kèm sao kê CSV hoặc XLSX"
          onClick={() => fileRef.current?.click()}
          className="grid size-10 cursor-pointer place-items-center rounded-control text-muted-foreground hover:bg-brand-soft hover:text-brand"
        >
          <Paperclip className="size-4" />
        </button>
        <textarea
          aria-label={placeholder}
          rows={1}
          value={text}
          placeholder={files.length ? `${files.length} file đính kèm. Thêm lời nhắn...` : placeholder}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              if (!disabled && !sending) void send()
            }
          }}
          className="max-h-36 min-w-0 flex-1 resize-none self-center bg-transparent text-base leading-6 outline-none [field-sizing:content] placeholder:text-muted-foreground max-sm:placeholder-shown:[field-sizing:fixed] max-sm:placeholder:overflow-hidden max-sm:placeholder:text-ellipsis max-sm:placeholder:whitespace-nowrap"
        />
        <button
          type="button"
          aria-label="Gửi"
          onClick={() => void send()}
          disabled={disabled || sending || (!text.trim() && files.length === 0)}
          className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-full bg-brand text-brand-foreground disabled:cursor-default disabled:opacity-35"
        >
          <ArrowUp className="size-4" />
        </button>
      </div>
      <p className="text-center text-xs text-muted-foreground max-sm:text-[11px] max-sm:leading-4">AI có thể đưa ra thông tin chưa chính xác. Bạn hãy kiểm tra lại thông tin quan trọng.</p>
    </div>
  )
}
