import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FlowyMark } from './FlowyMark'

export type EmptyStateAction = { id: string; label: string; icon: LucideIcon; onClick: () => void }

type EmptyStateProps = {
  /** Biểu tượng lucide của trang; bỏ trống thì dùng ký hiệu Flowy. */
  icon?: LucideIcon
  title: string
  description: string
  /** Dòng ghi chú trong khung nét đứt, ví dụ lý do chưa có dữ liệu. */
  note?: string
  /** Chỉ những lối đi màn hình vốn đã có; không thêm tính năng mới. */
  actions?: EmptyStateAction[]
  /** "h1" khi đây là nội dung chính của trang. */
  headingLevel?: 'h1' | 'h2'
}

/** Màn hình chưa có dữ liệu: ô biểu tượng, tiêu đề, mô tả và các thẻ lối đi tiếp. */
export function EmptyState({ icon: Icon, title, description, note, actions = [], headingLevel: Heading = 'h2' }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center py-6 text-center">
      <span className="grid size-24 place-items-center rounded-card border border-brand/20 bg-brand-soft text-brand">
        {Icon ? <Icon className="size-10" strokeWidth={1.5} /> : <FlowyMark className="size-14" />}
      </span>
      <Heading className="mt-6 text-[22px] leading-tight font-light tracking-tight text-balance min-[860px]:text-[28px]">{title}</Heading>
      <p className="mt-3 max-w-xl text-base text-muted-foreground">{description}</p>
      {note && <p className="mt-6 w-full max-w-xl rounded-card border border-dashed bg-app-surface px-4 py-5 text-muted-foreground">{note}</p>}
      {actions.length > 0 && (
        <div className={cn('mt-8 grid w-full gap-4', actions.length > 1 ? 'max-w-3xl sm:grid-cols-2' : 'max-w-sm')}>
          {actions.map(({ id, label, icon: ActionIcon, onClick }) => (
            <button
              key={id}
              type="button"
              onClick={onClick}
              className="flex min-h-20 cursor-pointer items-center gap-4 rounded-card border bg-app-surface p-4 text-left text-base font-medium shadow-card hover:border-brand"
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-control bg-brand-soft text-brand">
                <ActionIcon className="size-5" strokeWidth={1.75} />
              </span>
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
