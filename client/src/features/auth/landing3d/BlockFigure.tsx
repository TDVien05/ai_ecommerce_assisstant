import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '@/hooks/useReducedMotion'
import type { LandingScene } from './scene'

/**
 * Một hình khối 3D đứng yên của trang giới thiệu (`stage` là số thứ tự trong STAGES), mở thẳng ở hình đó.
 * Chỉ để trang trí: không có WebGL thì không hiện gì. three.js chỉ được nạp khi component này có mặt.
 */
export function BlockFigure({ stage, className }: { stage: number; className?: string }) {
  const reducedMotion = useReducedMotion()
  const container = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let scene: LandingScene | undefined
    let cancelled = false
    const theme = new MutationObserver(() => scene?.refreshColors())
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    void import('./scene')
      .then(({ createLandingScene }) => {
        if (cancelled || !container.current) return
        scene = createLandingScene(container.current, { reducedMotion, initial: stage })
      })
      .catch(() => { if (!cancelled) setFailed(true) })
    return () => {
      cancelled = true
      theme.disconnect()
      scene?.dispose()
    }
  }, [reducedMotion, stage])

  return failed ? null : <div ref={container} aria-hidden="true" className={className} />
}
