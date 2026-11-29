import { cn } from '@/lib/utils'

/**
 * Ký hiệu logo Flowy (xấp tiền), cắt từ public/flowy-logo.png.
 * Ảnh trang trí: luôn đặt cạnh chữ "Flowy" để có tên đọc được.
 */
export function FlowyMark({ className }: { className?: string }) {
  return <img src="/flowy-mark.png" alt="" width={24} height={24} className={cn('size-6 shrink-0', className)} />
}
