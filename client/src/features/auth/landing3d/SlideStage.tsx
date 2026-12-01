import { Children, useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { cn } from '@/lib/utils'
import type { LandingScene } from './scene'

/** Sau khi chuyển mục, chờ chừng này (ms) rồi mới nhận lần cuộn kế, để cảnh 3D kịp đổi hình. */
const LOCK = 700
/** Các sự kiện cuộn cách nhau dưới chừng này (ms) là cùng một lần cuộn, kể cả đà trượt của bàn di chuột. */
const GESTURE_GAP = 180
/** Quãng cuộn tối thiểu để tính là cố ý; cuộn nhẹ do chạm nhầm bàn di chuột thì bỏ qua. */
const THRESHOLD = 40
const SWIPE = 50

const interactive = 'input, textarea, select, [contenteditable="true"]'

/**
 * Trang cố định, không có thanh cuộn của trình duyệt: cuộn chuột, vuốt cảm ứng hoặc phím mũi tên
 * chuyển sang mục kế, và các khối 3D tan thành hạt rồi xếp thành hình ứng với mục đó. Mỗi con là một mục; `labels` là tên
 * mục, đọc cho trình đọc màn hình và hiện trong danh sách nhảy mục (chỉ hiện khi được focus bằng
 * bàn phím). Mục dài hơn màn hình thì tự cuộn bên trong nó. Mục không đang xem bị `inert`, nên chỉ
 * danh sách nhảy mục và phím mũi tên dẫn tới được chúng. Cảnh 3D chỉ để trang trí: không có WebGL
 * thì cột 3D ẩn đi và mọi mục vẫn dùng được.
 */
export function SlideStage({ labels, children }: { labels: string[]; children: ReactNode }) {
  const slides = Children.toArray(children)
  const reducedMotion = useReducedMotion()
  const [index, setIndex] = useState(0)
  const [failed, setFailed] = useState(false)
  const indexRef = useRef(0)
  const sceneRef = useRef<LandingScene | undefined>(undefined)
  const rootRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const panes = useRef<(HTMLDivElement | null)[]>([])
  const lockedUntil = useRef(0)

  const go = useCallback((next: number) => {
    const clamped = Math.min(slides.length - 1, Math.max(0, next))
    if (clamped === indexRef.current) return
    const leaving = panes.current[indexRef.current]
    // Mục sắp bị inert: giữ tiêu điểm bàn phím ở khung thay vì để nó rơi về đầu trang.
    if (leaving?.contains(document.activeElement)) rootRef.current?.focus({ preventScroll: true })
    indexRef.current = clamped
    setIndex(clamped)
    sceneRef.current?.setProgress(clamped)
  }, [slides.length])

  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    /** Mục hiện tại còn chỗ để tự cuộn theo hướng này không. */
    const scrollable = (direction: number) => {
      const pane = panes.current[indexRef.current]
      if (!pane || pane.scrollHeight <= pane.clientHeight + 1) return false
      return direction > 0 ? pane.scrollTop + pane.clientHeight < pane.scrollHeight - 1 : pane.scrollTop > 0
    }
    const inRange = (direction: number) => indexRef.current + direction >= 0 && indexRef.current + direction < slides.length

    // Một lần cuộn gồm cả đà trượt của bàn di chuột: các sự kiện đến liên tục, mỗi sự kiện cách nhau
    // dưới GESTURE_GAP. Mỗi lần cuộn chỉ chuyển tối đa một mục, và chỉ khi đã cuộn đủ THRESHOLD; đà
    // trượt của lần trước không bao giờ tính thành lần cuộn mới.
    let lastWheel = 0, accumulated = 0, handled = false
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return
      const now = performance.now()
      if (now - lastWheel > GESTURE_GAP) { handled = false; accumulated = 0 }
      lastWheel = now
      if (Math.abs(event.deltaY) < 1) return
      const direction = event.deltaY > 0 ? 1 : -1
      // Đang cuộn nội dung dài bên trong mục: chạm mép cũng không chuyển mục cho tới lần cuộn sau.
      if (scrollable(direction)) { handled = true; return }
      event.preventDefault()
      if (handled || now < lockedUntil.current) return
      accumulated = Math.sign(accumulated) === direction ? accumulated + event.deltaY : event.deltaY
      if (Math.abs(accumulated) < THRESHOLD || !inRange(direction)) return
      handled = true
      lockedUntil.current = now + LOCK
      go(indexRef.current + direction)
    }

    let startY = 0, startTop = 0
    const onTouchStart = (event: TouchEvent) => {
      startY = event.touches[0].clientY
      startTop = panes.current[indexRef.current]?.scrollTop ?? 0
    }
    const onTouchEnd = (event: TouchEvent) => {
      const delta = startY - event.changedTouches[0].clientY
      if (Math.abs(delta) < SWIPE) return
      // Nếu ngón tay vừa cuộn nội dung dài bên trong mục thì không chuyển mục.
      if ((panes.current[indexRef.current]?.scrollTop ?? 0) !== startTop) return
      const direction = delta > 0 ? 1 : -1
      if (scrollable(direction) || !inRange(direction)) return
      go(indexRef.current + direction)
    }

    const onKey = (event: KeyboardEvent) => {
      // Giữ phím không được lướt qua nhiều mục.
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || (event.target instanceof Element && event.target.closest(interactive))) return
      const keys: Record<string, () => void> = {
        ArrowDown: () => !scrollable(1) && go(indexRef.current + 1),
        PageDown: () => !scrollable(1) && go(indexRef.current + 1),
        ArrowUp: () => !scrollable(-1) && go(indexRef.current - 1),
        PageUp: () => !scrollable(-1) && go(indexRef.current - 1),
        Home: () => go(0),
        End: () => go(slides.length - 1),
      }
      const action = keys[event.key]
      if (!action) return
      event.preventDefault()
      action()
    }

    root.addEventListener('wheel', onWheel, { passive: false })
    root.addEventListener('touchstart', onTouchStart, { passive: true })
    root.addEventListener('touchend', onTouchEnd, { passive: true })
    window.addEventListener('keydown', onKey)
    return () => {
      root.removeEventListener('wheel', onWheel)
      root.removeEventListener('touchstart', onTouchStart)
      root.removeEventListener('touchend', onTouchEnd)
      window.removeEventListener('keydown', onKey)
    }
  }, [go, slides.length])

  useEffect(() => {
    let cancelled = false
    const theme = new MutationObserver(() => sceneRef.current?.refreshColors())
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    void import('./scene')
      .then(({ createLandingScene }) => {
        if (cancelled || !canvasRef.current) return
        sceneRef.current = createLandingScene(canvasRef.current, { reducedMotion })
        sceneRef.current.setProgress(indexRef.current)
      })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => {
      cancelled = true
      theme.disconnect()
      sceneRef.current?.dispose()
      sceneRef.current = undefined
    }
  }, [reducedMotion])

  return (
    <div ref={rootRef} tabIndex={-1} className="relative mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col outline-none min-[860px]:flex-row">
      <div aria-hidden="true" className={cn('h-[34%] shrink-0 px-5 min-[860px]:order-2 min-[860px]:h-auto min-[860px]:flex-1', failed && 'hidden')}>
        <div ref={canvasRef} className="size-full" />
      </div>
      <div className="relative min-h-0 flex-1 min-[860px]:order-1">
        {slides.map((slide, position) => (
          <div
            key={position}
            ref={(element) => { panes.current[position] = element }}
            inert={position !== index}
            className={cn(
              'absolute inset-0 flex flex-col overflow-y-auto overscroll-contain px-5 py-6 transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none',
              position === index ? 'translate-y-0 opacity-100' : cn('pointer-events-none opacity-0', position < index ? '-translate-y-6' : 'translate-y-6'),
            )}
          >
            <div className="m-auto w-full max-w-xl">{slide}</div>
          </div>
        ))}
        <p aria-live="polite" className="sr-only">Mục {index + 1} trên {slides.length}: {labels[index]}</p>
      </div>
      {/* Không thấy bằng mắt; hiện khi tiêu điểm bàn phím vào, để người dùng bàn phím và trình đọc màn hình nhảy tới mục bất kỳ. */}
      <nav aria-label="Các mục của trang giới thiệu" className="pointer-events-none fixed bottom-14 left-1/2 z-30 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 flex-wrap justify-center gap-1 border bg-app-surface p-1 opacity-0 focus-within:pointer-events-auto focus-within:opacity-100">
        {labels.map((label, position) => (
          <button
            key={label}
            type="button"
            aria-current={position === index ? 'step' : undefined}
            onClick={() => go(position)}
            className={cn('cursor-pointer rounded-control px-2 py-1 text-xs', position === index ? 'bg-brand text-brand-foreground' : 'hover:bg-accent')}
          >
            {position + 1}. {label}
          </button>
        ))}
      </nav>
    </div>
  )
}
