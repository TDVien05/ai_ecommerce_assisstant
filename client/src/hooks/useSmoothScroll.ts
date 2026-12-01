import { useEffect } from 'react'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'
import { useReducedMotion } from './useReducedMotion'

/** Những vùng luôn cuộn theo mặc định của trình duyệt. */
const NATIVE_SCROLL = 'textarea, pre, table, [role="dialog"], [role="alertdialog"], [data-slot="dialog-overlay"]'

/**
 * Cuộn mượt cho trang cuộn bằng window (trang công khai).
 * Không dùng trong AppShell: ở đó các khung bên trong tự cuộn.
 */
export function useSmoothScroll(enabled = true) {
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    if (reducedMotion || !enabled) return
    const lenis = new Lenis({
      autoRaf: true,
      anchors: true,
      // Vùng cuộn lồng bên trong (ví dụ bảng cuộn ngang) tự cuộn.
      allowNestedScroll: true,
      prevent: (node) => node.matches(NATIVE_SCROLL),
    })
    return () => lenis.destroy()
  }, [reducedMotion, enabled])
}
