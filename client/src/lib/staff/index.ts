import { api } from '@/lib/api'

export type StaffMember = { id: string; email: string; name: string; disabled: boolean; createdAt: string }

/** Chỉ chủ cửa hàng gọi được; tài khoản nhân viên nhận 403. */
export const staffApi = {
  list: () => api.get<{ items: StaffMember[] }>('/staff'),
  create: (body: { name: string; email: string; password: string }) => api.post<{ item: StaffMember }>('/staff', body),
  setDisabled: (id: string, disabled: boolean) => api.patch<{ item: StaffMember }>(`/staff/${encodeURIComponent(id)}`, { disabled }),
  resetPassword: (id: string, password: string) => api.post<null>(`/staff/${encodeURIComponent(id)}/password`, { password }),
}
