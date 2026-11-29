import { api } from '@/lib/api'
import type { ProductsApi } from './types'

export const httpProducts: ProductsApi = {
  list: (query = {}) => api.get('/products', query),
  get: (id) => api.get(`/products/${encodeURIComponent(id)}`),
  create: (body) => api.post('/products', body),
  update: (id, body) => api.patch(`/products/${encodeURIComponent(id)}`, body),
  remove: (id) => api.delete(`/products/${encodeURIComponent(id)}`),
  importFile: (file) => api.upload('/products/import', file),
  template: () => api.download('/products/import-template'),
}
