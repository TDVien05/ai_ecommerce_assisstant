import { useId, useState } from 'react'
import type { InputHTMLAttributes, ReactNode } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export type FieldStatus = { tone: 'ok' | 'error' | 'busy'; text: string }

const statusClass: Record<FieldStatus['tone'], string> = { ok: 'text-risk-low', error: 'text-risk-high', busy: 'text-muted-foreground' }

type FormFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  label: string
  value: string
  onChange: (value: string) => void
  /** Gợi ý dưới ô, gắn với ô bằng aria-describedby. */
  hint?: ReactNode
  /** Lỗi của ô này. */
  error?: string
  /** Kết quả kiểm tra không phải lỗi hoặc lỗi đang chờ: "Đang kiểm tra…", "Mật khẩu đúng.". */
  status?: FieldStatus
  /**
   * Ô chứa bí mật (mật khẩu, mã truy cập): có nút hiện/ẩn. Giá trị là danh từ trong tên nút, ví dụ
   * "mật khẩu" cho "Hiện mật khẩu". Không dùng lại chữ của `label` để tên nút không lẫn với tên ô.
   */
  secret?: string
}

/**
 * Ô nhập của form: nhãn luôn hiện, gợi ý và lỗi nằm ngay dưới ô và gắn với ô. Dùng cho đăng nhập,
 * đăng ký và các form cấu hình.
 */
export function FormField({ label, value, onChange, hint, error, status, secret, className, id: given, ...input }: FormFieldProps) {
  const generated = useId()
  // `id` cố định khi nơi khác cần tìm ô theo mã, ví dụ khung báo lỗi đưa tiêu điểm tới ô sai.
  const id = given ?? generated
  const [shown, setShown] = useState(false)
  const describedBy = [hint && `${id}-hint`, status && `${id}-status`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      <div className="relative">
        <Input
          {...input}
          id={id}
          type={secret ? (shown ? 'text' : 'password') : input.type}
          value={value}
          aria-invalid={error || status?.tone === 'error' ? true : undefined}
          aria-describedby={describedBy}
          className={cn(secret && 'pr-10', className)}
          onChange={(event) => onChange(event.target.value)}
        />
        {secret && (
          <Button type="button" variant="ghost" size="icon-sm" className="absolute top-1/2 right-0.5 -translate-y-1/2" aria-label={`${shown ? 'Ẩn' : 'Hiện'} ${secret}`} aria-pressed={shown} disabled={input.disabled} onClick={() => setShown(!shown)}>
            {shown ? <EyeOff strokeWidth={1.75} /> : <Eye strokeWidth={1.75} />}
          </Button>
        )}
      </div>
      {hint && <p id={`${id}-hint`} className="m-0 text-xs text-muted-foreground">{hint}</p>}
      {status && <p id={`${id}-status`} role={status.tone === 'error' ? 'alert' : 'status'} className={cn('m-0 text-xs', statusClass[status.tone])}>{status.text}</p>}
      {error && <p id={`${id}-error`} role="alert" className="m-0 text-xs text-risk-high">{error}</p>}
    </div>
  )
}

const toneClass = { good: 'bg-risk-low', bad: 'bg-risk-high', warn: 'bg-risk-mid', idle: 'bg-muted-foreground' }

/** Một dòng trạng thái: ô vuông màu kèm chữ, để trạng thái không chỉ dựa vào màu. */
export function StatusItem({ tone, children }: { tone: keyof typeof toneClass; children: ReactNode }) {
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden="true" className={cn('size-2 shrink-0', toneClass[tone])} />
      {children}
    </li>
  )
}

/** Một lựa chọn bật/tắt: ô tích, nhãn, và dòng giải thích gắn với ô bằng aria-describedby. */
export function OptionRow({ label, help, helpId, ...input }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: string; help?: ReactNode; helpId?: string }) {
  const id = useId()
  const descriptionId = helpId ?? `${id}-help`
  return (
    <div className="flex flex-col gap-1">
      <label className="flex min-h-6 items-center gap-2 text-sm font-medium">
        <input {...input} type="checkbox" className="size-4 accent-primary" aria-describedby={help ? descriptionId : undefined} />
        {label}
      </label>
      {help && <p id={descriptionId} className="m-0 pl-6 text-sm text-muted-foreground">{help}</p>}
    </div>
  )
}
