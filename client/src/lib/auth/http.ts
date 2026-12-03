import { api, authToken } from '@/lib/api'
import type { AuthApi, Session } from './types'

export const httpAuth: AuthApi = {
  async login(credentials) {
    const { token } = await api.post<{ token: string }>('/auth/login', credentials)
    authToken.set(token)
  },
  async register(data) { const { token } = await api.post<{ token: string }>('/auth/register', data); authToken.set(token) },
  async demo() { const { token } = await api.post<{ token: string }>('/auth/demo'); authToken.set(token) },
  me: () => api.get<Session>('/auth/me'),
  async changePassword(body) { const { token } = await api.post<{ token: string }>('/auth/password', body); authToken.set(token) },
  logout: () => authToken.clear(),
}
