import { httpProducts } from './http'
import type { ProductsApi } from './types'

/** Quản lý sản phẩm chỉ chạy với dữ liệu thật; không có bản mẫu. */
export const productsApi: ProductsApi = httpProducts
export * from './types'
