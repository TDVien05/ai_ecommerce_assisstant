import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { toast } from 'sonner'
import { toastDone } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { shopApi, type ShopSettings as ShopData } from '@/lib/shop'
import { cta } from '@/lib/typography'

/** Tab "Cấu hình cửa hàng": shop name and dispatch province. Bank and Facebook live in their own tabs. */
export function ShopSettings() {
  const [shop, setShop] = useState<ShopData | null>(null)
  const [saved, setSaved] = useState<ShopData | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [provinces, setProvinces] = useState<string[]>([])

  function load() {
    Promise.all([shopApi.get(), shopApi.provinces()])
      .then(([result, options]) => { setShop(result.shop); setSaved(result.shop); setProvinces(options.provinces); setError('') })
      .catch((err: unknown) => setError(err instanceof Error ? err.message : 'Không tải được cài đặt.'))
  }
  useEffect(() => { load() }, [])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!shop || !saved) return
    const previous = saved
    setBusy(true); setError('')
    try {
      const result = await shopApi.update({ name: shop.name, dispatchProvince: shop.dispatchProvince ?? null })
      setShop(result.shop); setSaved(result.shop)
      toastDone('Đã lưu cài đặt cửa hàng.', () => {
        shopApi.update({ name: previous.name, dispatchProvince: previous.dispatchProvince ?? null })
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
      <label className="flex flex-col gap-2">Tỉnh, thành phố gửi hàng
        <select className="h-9 rounded-sm border border-input bg-background px-3 text-sm" value={shop.dispatchProvince ?? ''}
          onChange={(event) => setShop({ ...shop, dispatchProvince: event.target.value || null })}>
          <option value="">Chưa chọn</option>
          {provinces.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <span className="text-sm text-muted-foreground">Dùng để tính phí giao hàng giả lập. Đây không phải bảng giá của GHN hay đơn vị vận chuyển nào.</span>
      </label>
      <div><Button type="submit" size="lg" className={cta} disabled={busy}>Lưu cài đặt</Button></div>
    </form>}
  </div>
}
