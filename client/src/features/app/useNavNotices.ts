import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { alertsApi } from '@/lib/alerts'
import { conversationsApi } from '@/lib/conversations'
import { ordersApi } from '@/lib/orders'
import { isReal } from '@/lib/realApi'
import { FEATURES } from './features'
import { navNotices, type NavData } from './navNotices'

const REFRESH_MS = 30_000
const EVENTS = ['flowy:orders-changed', 'flowy:alerts-changed', 'flowy:conversations-changed', 'flowy:messenger-update']

/** Các trang chức năng kèm số việc đang chờ. Cửa hàng thật không bao giờ đếm dữ liệu mẫu. */
export function useNavNotices(demo: boolean) {
  const [data, setData] = useState<NavData>({})
  // Đổi trang cũng đếm lại: việc vừa xử lý ở trang trước phải biến mất.
  const { pathname } = useLocation()

  useEffect(() => {
    let active = true
    let scheduled: number | undefined
    let latest = 0
    async function load() {
      const id = ++latest
      const wanted = (source: string) => demo || isReal(source)
      const [paid, orders, alerts, conversations] = await Promise.allSettled([
        wanted('orders') ? ordersApi.list({ status: 'PAID' }) : Promise.resolve({ items: [] }),
        wanted('orders') ? ordersApi.list() : Promise.resolve({ items: [] }),
        wanted('alerts') ? alertsApi.list({ status: 'OPEN' }) : Promise.resolve({ items: [] }),
        wanted('conversations') ? conversationsApi.list() : Promise.resolve({ items: [] }),
      ])
      if (!active || id !== latest) return
      // Một nguồn lỗi thì giữ số đã biết của nguồn đó.
      setData((previous) => ({
        paidOrders: paid.status === 'fulfilled' ? paid.value.items : previous.paidOrders,
        orders: orders.status === 'fulfilled' ? orders.value.items : previous.orders,
        alerts: alerts.status === 'fulfilled' ? alerts.value.items : previous.alerts,
        conversations: conversations.status === 'fulfilled' ? conversations.value.items : previous.conversations,
      }))
    }
    function queue() {
      if (document.visibilityState === 'hidden' || scheduled !== undefined) return
      scheduled = window.setTimeout(() => { scheduled = undefined; void load() }, 300)
    }
    queue()
    const poll = window.setInterval(queue, REFRESH_MS)
    for (const name of EVENTS) window.addEventListener(name, queue)
    document.addEventListener('visibilitychange', queue)
    return () => {
      active = false
      window.clearInterval(poll)
      window.clearTimeout(scheduled)
      for (const name of EVENTS) window.removeEventListener(name, queue)
      document.removeEventListener('visibilitychange', queue)
    }
  }, [demo, pathname])

  return useMemo(() => {
    const notices = navNotices(data)
    return FEATURES.map((feature) => ({ ...feature, notice: notices[feature.id] }))
  }, [data])
}
