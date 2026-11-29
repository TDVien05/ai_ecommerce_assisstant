/**
 * Endpoint, hình dạng và mã lỗi là đề xuất cần server xác nhận.
 * Method | Path | Request | Response | Lỗi
 * GET | /api/shop | — | { shop: ShopSettings } | 401, 404
 * PUT | /api/shop | Partial<ShopSettings> & { password? } | { shop: ShopSettings } | 400, 401, 403, 404
 * POST | /api/shop/verify-password | { password } | 204 | 400, 401, 403, 429
 * Không trả token hoặc bí mật qua API này.
 */
export type ShopSettings = { name: string; bankCode: string | null; bankAccountNumber: string | null; bankAccountName: string | null }
export interface ShopApi {
  get(): Promise<{ shop: ShopSettings }>
  /** Đổi tài khoản nhận tiền cần gửi kèm mật khẩu của chủ cửa hàng. */
  update(body: Partial<ShopSettings> & { password?: string }): Promise<{ shop: ShopSettings }>
  /** 204 khi mật khẩu đúng; sai trả 400, thử quá nhiều trả 429. */
  verifyPassword(password: string): Promise<void>
}
