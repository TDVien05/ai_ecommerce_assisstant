import SplitText from '@/components/SplitText'
import { useReducedMotion } from '@/hooks/useReducedMotion'

type RevealTextProps = {
  /** Đoạn chữ tĩnh do nhóm viết. Không truyền nội dung do người dùng nhập. */
  text: string
  className?: string
}

const FROM = { opacity: 0, y: 12 }
const TO = { opacity: 1, y: 0 }

/**
 * Đoạn văn hiện dần từng dòng một lần khi mở trang. Chỉ dùng cho trang công khai.
 * Khi bật giảm chuyển động thì là đoạn văn thường, hiện ngay.
 */
export function RevealText({ text, className }: RevealTextProps) {
  const reducedMotion = useReducedMotion()
  if (reducedMotion) return <p className={className}>{text}</p>

  return (
    <div className={className}>
      {/* SplitText ẩn từng dòng khỏi trình đọc màn hình và dùng aria-label, thứ không được đảm bảo đọc trên <p>. */}
      <p className="sr-only">{text}</p>
      <div aria-hidden="true">
        <SplitText
          text={text}
          splitType="lines"
          // 'load': không phụ thuộc cuộn, chữ không thể kẹt ở trạng thái ẩn.
          trigger="load"
          textAlign="left"
          duration={0.5}
          delay={80}
          from={FROM}
          to={TO}
          // w-full: SplitText đặt inline-block; cần rộng theo khung để chia lại dòng khi đổi cỡ.
          className="w-full align-top"
        />
      </div>
    </div>
  )
}
