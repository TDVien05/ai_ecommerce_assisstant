import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { toast } from 'sonner'
import { toastDone } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { shopApi, type ShopSettings as ShopData } from '@/lib/shop'

/** Tab "Cấu hình cửa hàng": only the shop name. Bank and Facebook live in their own tabs. */
export function ShopSettings() {
  const [shop, setShop] = useState<ShopData | null>(null)
  const [saved, setSaved] = useState<ShopData | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function load() {
    shopApi.get()
      .then((result) => { setShop(result.shop); setSaved(result.shop); setError('') })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Không tải được cài đặt.'))
  }
  useEffect(() => { load() }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!shop || !saved) return
    const previous = saved
    setBusy(true); setError('')
    try {
      const result = await shopApi.update({ name: shop.name })
      setShop(result.shop); setSaved(result.shop)
      toastDone('Đã lưu tên cửa hàng.', () => {
        shopApi.update({ name: previous.name })
          .then((restored) => { setShop(restored.shop); setSaved(restored.shop) })
          .catch((err: unknown) => toast.error(err instanceof Error ? err.message : 'Không hoàn tác được.'))
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được cài đặt.')
    } finally { setBusy(false) }
  }

  return <div className="flex max-w-xl flex-col gap-4">
    {error && <p role="alert">{error} <Button variant="outline" onClick={load}>Thử lại</Button></p>}
    {!shop && !error && <p>Đang tải cài đặt…</p>}
    {shop && <form className="flex flex-col gap-4" onSubmit={submit}>
      <label className="flex flex-col gap-2">Tên cửa hàng<Input required value={shop.name} onChange={(event) => setShop({ ...shop, name: event.target.value })} /></label>
      <div><Button type="submit" disabled={busy}>Lưu cài đặt</Button></div>
    </form>}
  </div>
}
