import { useState } from 'react'
import { Money } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { productsApi, type Product } from '@/lib/products'

const SEASON_OPTIONS = [
  ['', 'Không rõ'],
  ['bon_mua', 'Bốn mùa'],
  ['xuan', 'Xuân'],
  ['ha', 'Hạ'],
  ['thu', 'Thu'],
  ['dong', 'Đông'],
] as const

const nullIfEmpty = (value: string) => (value.trim() === '' ? null : value.trim())
const toAmount = (value: string) => (value.trim() === '' ? 0 : Number(value))
const isAmount = (value: number) => Number.isSafeInteger(value) && value >= 0

/** Tạo hoặc sửa một sản phẩm. `product` là 'new' khi tạo. */
export function ProductDialog({ product, onClose, onSaved }: { product: Product | 'new'; onClose: () => void; onSaved: () => void }) {
  const creating = product === 'new'
  const [name, setName] = useState(creating ? '' : product.name)
  const [sku, setSku] = useState(creating ? '' : product.sku ?? '')
  const [description, setDescription] = useState(creating ? '' : product.description ?? '')
  const [price, setPrice] = useState(creating ? '' : String(product.price))
  const [cost, setCost] = useState(creating ? '' : String(product.cost ?? 0))
  const [stock, setStock] = useState(creating ? '' : String(product.stock))
  const [imageUrl, setImageUrl] = useState(creating ? '' : product.imageUrl ?? '')
  const [category, setCategory] = useState(creating ? '' : product.category ?? '')
  const [season, setSeason] = useState(creating ? '' : product.season ?? '')
  const [tags, setTags] = useState(creating ? '' : product.tags.join(', '))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function save() {
    const amount = toAmount(price)
    const unitCost = toAmount(cost)
    const quantity = toAmount(stock)
    if (name.trim() === '') return setError('Bạn nhập tên sản phẩm.')
    if (!isAmount(amount) || price.trim() === '') return setError('Giá bán phải là số nguyên không âm.')
    if (!isAmount(unitCost)) return setError('Giá vốn phải là số nguyên không âm.')
    if (!isAmount(quantity)) return setError('Tồn kho phải là số nguyên không âm.')
    const body = {
      name: name.trim(),
      sku: nullIfEmpty(sku),
      description: nullIfEmpty(description),
      price: amount,
      cost: unitCost,
      stock: quantity,
      image_url: nullIfEmpty(imageUrl),
      category: nullIfEmpty(category),
      season: season === '' ? null : (season as Product['season']),
      tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean).slice(0, 10),
    }
    setSaving(true)
    setError('')
    try {
      if (creating) await productsApi.create(body)
      else await productsApi.update(product.id, body)
      onSaved()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không lưu được sản phẩm. Bạn thử lại nhé.')
      setSaving(false)
    }
  }

  return <Dialog open onOpenChange={(open) => !open && onClose()}>
    <DialogContent showCloseButton={false} className="app-surface max-h-[85dvh] overflow-y-auto rounded-card shadow-overlay sm:max-w-md">
      <DialogHeader><DialogTitle>{creating ? 'Thêm sản phẩm' : 'Sửa sản phẩm'}</DialogTitle></DialogHeader>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1"><span className="text-sm">Tên sản phẩm</span>
          <Input value={name} maxLength={200} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1"><span className="text-sm">Mã hàng</span>
          <Input value={sku} maxLength={100} onChange={(event) => setSku(event.target.value)} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1"><span className="text-sm">Giá bán (VND)</span>
            <Input type="number" min={0} step={1} inputMode="numeric" value={price} onChange={(event) => setPrice(event.target.value)} />
          </label>
          <label className="flex flex-col gap-1"><span className="text-sm">Giá vốn (VND)</span>
            <Input type="number" min={0} step={1} inputMode="numeric" value={cost} onChange={(event) => setCost(event.target.value)} />
          </label>
        </div>
        <label className="flex flex-col gap-1"><span className="text-sm">Tồn kho</span>
          <Input type="number" min={0} step={1} inputMode="numeric" value={stock} onChange={(event) => setStock(event.target.value)} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1"><span className="text-sm">Danh mục</span>
            <Input value={category} maxLength={40} placeholder="Áo, Quần, Phụ kiện" onChange={(event) => setCategory(event.target.value)} />
          </label>
          <label className="flex flex-col gap-1"><span className="text-sm">Mùa</span>
            <select
              aria-label="Mùa"
              className="h-8 w-full rounded-sm border border-input bg-transparent px-2.5 py-1 text-sm outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
              value={season}
              onChange={(event) => setSeason(event.target.value)}
            >
              {SEASON_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        <label className="flex flex-col gap-1"><span className="text-sm">Thẻ (cách nhau bằng dấu phẩy)</span>
          <Input value={tags} maxLength={400} placeholder="áo len, mùa đông, giữ ấm" onChange={(event) => setTags(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1"><span className="text-sm">Mô tả</span>
          <Input value={description} maxLength={1000} onChange={(event) => setDescription(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1"><span className="text-sm">Đường dẫn ảnh</span>
          <Input value={imageUrl} maxLength={500} placeholder="https://" onChange={(event) => setImageUrl(event.target.value)} />
        </label>
        {price.trim() !== '' && isAmount(toAmount(price)) && <p className="m-0 text-sm text-muted-foreground">Giá bán hiển thị: <Money value={toAmount(price)} /></p>}
        {error && <p role="alert" className="m-0 text-destructive">{error}</p>}
      </div>
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>Hủy</Button>
        <Button disabled={saving} onClick={save}>{saving ? 'Đang lưu…' : 'Lưu sản phẩm'}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
