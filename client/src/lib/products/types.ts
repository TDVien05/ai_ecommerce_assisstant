/**
 * Method | Path | Request | Response | Lỗi
 * GET | /api/products | q?, page?, limit?, includeInactive=1? | { items, page, limit, total } | 400, 401
 * POST | /api/products | { name, sku?, description?, price, cost?, stock?, variants?, image_url? } | 201 { item } | 400, 401
 * GET | /api/products/:id | — | { item } | 400, 401, 404
 * PATCH | /api/products/:id | các trường của POST, tất cả tùy chọn, thêm is_active | { item } | 400, 401, 404
 * DELETE | /api/products/:id | — | { item } (đã ẩn, is_active=false) | 400, 401, 404
 * POST | /api/products/import | multipart `file` (.xlsx) | { created, updated } | 400, 401, 413
 * GET | /api/products/import-template | — | tệp .xlsx mẫu | 401
 * Sản phẩm của cửa hàng khác trả 404, giống sản phẩm không tồn tại.
 */
export type ProductSeason = 'xuan' | 'ha' | 'thu' | 'dong' | 'bon_mua'

export type Product = {
  id: string
  sku: string | null
  name: string
  description: string | null
  price: number
  /** Máy chủ không gửi giá vốn cho tài khoản nhân viên. */
  cost?: number
  stock: number
  variants: Record<string, unknown>
  imageUrl: string | null
  isActive: boolean
  tags: string[]
  season: ProductSeason | null
  category: string | null
  createdAt: string
}

/** Tiền là số nguyên VND; image_url giữ tên trường của API. */
export type ProductInput = {
  name: string
  sku?: string | null
  description?: string | null
  price: number
  cost?: number
  stock?: number
  variants?: Record<string, unknown>
  image_url?: string | null
  tags?: string[]
  season?: ProductSeason | null
  category?: string | null
}

export interface ProductsApi {
  list(query?: { q?: string; page?: number; limit?: number; includeInactive?: '1' }): Promise<{ items: Product[]; page: number; limit: number; total: number }>
  get(id: string): Promise<{ item: Product }>
  create(body: ProductInput): Promise<{ item: Product }>
  update(id: string, body: Partial<ProductInput> & { is_active?: boolean }): Promise<{ item: Product }>
  remove(id: string): Promise<{ item: Product }>
  importFile(file: File): Promise<{ created: number; updated: number }>
  template(): Promise<Blob>
}
