import { useAuth } from './useAuth'

/** Chủ cửa hàng thấy đủ nút; nhân viên bị ẩn những việc máy chủ sẽ từ chối. */
export function useIsOwner() {
  return useAuth().session?.user.role !== 'STAFF'
}
