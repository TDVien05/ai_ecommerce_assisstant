import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Money } from '@/components/flowy'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { productsApi, type Product } from '@/lib/products'
import { ProductDialog } from './ProductDialog'
import { useIsOwner } from '@/features/auth/useIsOwner'

const PAGE_SIZE = 10

export function ProductsPage() {
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [total, setTotal] = useState(0)
  const [items, setItems] = useState<Product[] | null>(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState<Product | 'new' | null>(null)
  const [hiding, setHiding] = useState<Product | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const requestId = useRef(0)
  const isOwner = useIsOwner()

  const load = useCallback(() => {
    const id = ++requestId.current
    setError('')
    productsApi.list({ ...(query.trim() ? { q: query.trim() } : {}), includeInactive: '1', page, limit: PAGE_SIZE })
      .then((data) => {
        if (id !== requestId.current) return
        const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE))
        if (page > pages) {
          setItems(null)
          setPage(pages)
          return
        }
        setItems(data.items)
        setTotal(data.total)
      })
      .catch(() => { if (id === requestId.current) setError('Không tải được sản phẩm. Bạn thử lại nhé.') })
  }, [page, query])

  useEffect(() => {
    const timer = setTimeout(load, 250)
    return () => clearTimeout(timer)
  }, [load])

  async function setActive(product: Product, isActive: boolean) {
    setBusyId(product.id)
    setError('')
    try {
      await productsApi.update(product.id, { is_active: isActive })
      setHiding(null)
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đổi được trạng thái sản phẩm. Bạn thử lại nhé.')
    } finally {
      setBusyId(null)
    }
  }

  async function importFile(file: File) {
    setImporting(true)
    setError('')
    try {
      const result = await productsApi.importFile(file)
      toast.success(`Đã thêm ${result.created} sản phẩm, cập nhật ${result.updated} sản phẩm.`)
      load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không nhập được tệp. Bạn thử lại nhé.')
    } finally {
      setImporting(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  async function downloadTemplate() {
    try {
      const blob = await productsApi.template()
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'mau-san-pham.xlsx'
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không tải được tệp mẫu. Bạn thử lại nhé.')
    }
  }

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return <div className="flex flex-col gap-4">
    <div className="flex flex-wrap items-center gap-2">
      <Input aria-label="Tìm sản phẩm" placeholder="Tìm tên hoặc mã hàng" value={query} maxLength={100} onChange={(event) => { setQuery(event.target.value); setPage(1) }} className="max-w-sm" />
      <span className="flex-1" />
      {isOwner && <>
      <Button variant="outline" onClick={downloadTemplate}>Tệp mẫu</Button>
      <Button variant="outline" disabled={importing} onClick={() => fileInput.current?.click()}>{importing ? 'Đang nhập…' : 'Nhập từ Excel'}</Button>
      <Button onClick={() => setEditing('new')}>Thêm sản phẩm</Button>
      <input ref={fileInput} type="file" accept=".xlsx" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) importFile(file) }} />
      </>}
    </div>
    {isOwner && <p className="m-0 text-xs text-muted-foreground">Tệp .xlsx tối đa 500 dòng. Bắt buộc có cột Tên sản phẩm và Giá bán; dòng có Mã hàng trùng sẽ cập nhật sản phẩm đó.</p>}
    {error && <div role="alert">{error} <Button variant="outline" onClick={load}>Thử lại</Button></div>}
    {!items && !error && <p>Đang tải sản phẩm…</p>}
    {items?.length === 0 && <p className="text-muted-foreground">Chưa có sản phẩm phù hợp.</p>}
    {!!items?.length && <div className="overflow-x-auto border border-border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Tên</TableHead>
            <TableHead>Mã hàng</TableHead>
            <TableHead className="text-right">Giá bán</TableHead>
            <TableHead className="text-right">Tồn kho</TableHead>
            <TableHead>Trạng thái</TableHead>
            {isOwner && <TableHead />}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((product) => <TableRow key={product.id}>
            <TableCell>{product.name}</TableCell>
            <TableCell className="text-muted-foreground">{product.sku ?? '—'}</TableCell>
            <TableCell className="text-right"><Money value={product.price} /></TableCell>
            <TableCell className="text-right">{product.stock}</TableCell>
            <TableCell>{product.isActive ? 'Đang bán' : 'Ngừng bán'}</TableCell>
            {isOwner && <TableCell className="text-right">
              <Button variant="ghost" size="sm" onClick={() => setEditing(product)}>Sửa</Button>
              {product.isActive
                ? <Button variant="ghost" size="sm" disabled={busyId === product.id} onClick={() => setHiding(product)}>Ngừng bán</Button>
                : <Button variant="ghost" size="sm" disabled={busyId === product.id} onClick={() => setActive(product, true)}>Bán lại</Button>}
            </TableCell>}
          </TableRow>)}
        </TableBody>
      </Table>
    </div>}
    {!!items?.length && <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="m-0 text-xs text-muted-foreground">Tổng {total} sản phẩm</p>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Trang trước</Button>
        <span className="text-sm text-muted-foreground">Trang {page}/{pages}</span>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Trang sau</Button>
      </div>
    </div>}
    <p className="text-xs text-muted-foreground">Nguồn: dữ liệu sản phẩm của cửa hàng.</p>
    {editing && <ProductDialog product={editing} onClose={() => setEditing(null)} onSaved={load} />}
    {hiding && <Dialog open onOpenChange={(open) => !open && setHiding(null)}>
      <DialogContent showCloseButton={false} className="app-surface rounded-card shadow-overlay sm:max-w-sm">
        <DialogHeader><DialogTitle>Ngừng bán “{hiding.name}”?</DialogTitle></DialogHeader>
        <p className="m-0 text-muted-foreground">Sản phẩm sẽ ẩn khỏi danh sách bán. Đơn cũ và báo cáo vẫn giữ nguyên.</p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setHiding(null)}>Giữ bán</Button>
          <Button variant="destructive" disabled={busyId === hiding.id} onClick={() => setActive(hiding, false)}>{busyId === hiding.id ? 'Đang ẩn…' : 'Ngừng bán'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>}
  </div>
}
