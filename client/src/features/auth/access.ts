export type Role = 'OWNER' | 'STAFF'

/** Trang chức năng nhân viên mở được. Máy chủ mới là nơi chặn quyền; danh sách này chỉ để giao diện gọn. */
export const STAFF_PAGES = ['orders', 'products', 'fraud', 'messenger']

export const canOpen = (role: Role, page: string) => role === 'OWNER' || STAFF_PAGES.includes(page)
