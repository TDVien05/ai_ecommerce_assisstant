import { mockShop } from './mock'
import { httpShop } from './http'
import { isReal } from '@/lib/realApi'
import type { ShopApi } from './types'

/** Dùng bản thật, trừ khi VITE_MOCK_API có "shop". */
export const shopApi: ShopApi = isReal('shop') ? httpShop : mockShop

export * from './types'
