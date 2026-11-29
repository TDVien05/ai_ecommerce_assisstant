import AnimatedContent from '@/components/AnimatedContent'
import { useReducedMotion } from '@/hooks/useReducedMotion'

type RevealBlockProps = {
  /** Khối tĩnh. Không bọc form, lỗi, cảnh báo, vùng live hay nội dung người dùng nhập. */
  children: React.ReactNode
  /** Đặt lớp lưới ở đây: các ô con trực tiếp hiện lần lượt. */
  className?: string
  /** Giây chờ trước khi bắt đầu. */
  delay?: number
}

/**
 * Các ô con hiện dần và trượt lên một lần khi mở trang. Chỉ dùng cho trang công khai.
 * Khi bật giảm chuyển động thì là div thường, hiện ngay.
 */
export function RevealBlock({ children, className, delay = 0 }: RevealBlockProps) {
  const reducedMotion = useReducedMotion()
  if (reducedMotion) return <div className={className}>{children}</div>

  return (
    <AnimatedContent
      // 'mount': không phụ thuộc cuộn. Với 'scroll', khối ở cuối trang ngắn có thể bị ẩn mãi.
      trigger="mount"
      distance={12}
      duration={0.45}
      stagger={0.06}
      delay={delay}
      className={className}
    >
      {children}
    </AnimatedContent>
  )
}
