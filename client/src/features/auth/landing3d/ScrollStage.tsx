import { Children, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import { cn } from '@/lib/utils'
import type { LandingScene } from './scene'

/** Nửa độ dài đoạn chuyển hình quanh ranh giới hai mục, tính theo chiều cao vùng đọc. */
const BLEND = 0.3

const clamp = (value: number) => Math.min(1, Math.max(0, value))

/**
 * Các mục của trang giới thiệu, cuộn bằng window như trang thường. Cảnh 3D dính bên cạnh chữ (màn
 * hẹp: phía trên) và đổi hình theo vị trí cuộn: đứng yên ở hình của mục đang đọc, tan thành hạt khi
 * đi qua ranh giới giữa hai mục. Mỗi con là một mục. Cảnh 3D chỉ để trang trí: không có WebGL thì
 * cột 3D ẩn đi và mọi mục vẫn dùng được.
 */
export function ScrollStage({ children }: { children: ReactNode }) {
  const sections = Children.toArray(children)
  const reducedMotion = useReducedMotion()
  const [failed, setFailed] = useState(false)
  const sceneRef = useRef<LandingScene | undefined>(undefined)
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLDivElement>(null)
  const items = useRef<(HTMLDivElement | null)[]>([])
  const progress = useRef(0)

  useEffect(() => {
    let frame = 0
    const measure = () => {
      frame = 0
      const stage = stageRef.current
      // Màn hẹp: cảnh 3D che phần trên, vùng đọc nằm bên dưới nó.
      const covered = stage && window.innerWidth < 860 ? stage.offsetHeight : 0
      const area = window.innerHeight - covered
      const line = covered + area / 2
      const blend = area * BLEND
      progress.current = items.current.slice(1).reduce((sum, item) => (
        item ? sum + clamp((line + blend - item.getBoundingClientRect().top) / (2 * blend)) : sum
      ), 0)
      sceneRef.current?.setProgress(progress.current)
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(measure) }
    measure()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const theme = new MutationObserver(() => sceneRef.current?.refreshColors())
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    void import('./scene')
      .then(({ createLandingScene }) => {
        if (cancelled || !canvasRef.current) return
        sceneRef.current = createLandingScene(canvasRef.current, { reducedMotion, initial: Math.round(progress.current) })
        sceneRef.current.setProgress(progress.current)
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
    <div className="mx-auto flex w-full max-w-6xl flex-col min-[860px]:flex-row min-[860px]:items-start">
      <div
        ref={stageRef}
        aria-hidden="true"
        className={cn('sticky top-0 z-10 h-[34svh] shrink-0 bg-app-canvas px-5 min-[860px]:order-2 min-[860px]:h-[calc(100svh-4rem)] min-[860px]:flex-1', failed && 'hidden')}
      >
        <div ref={canvasRef} className="size-full" />
      </div>
      <div className="min-w-0 flex-1 min-[860px]:order-1">
        {sections.map((section, position) => (
          <div
            key={position}
            ref={(element) => { items.current[position] = element }}
            className="flex min-h-[66svh] flex-col justify-center px-5 py-10 min-[860px]:min-h-[calc(100svh-4rem)]"
          >
            <div className="mx-auto w-full max-w-xl">{section}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
