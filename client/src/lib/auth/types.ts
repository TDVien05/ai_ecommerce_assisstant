export type Credentials = { email: string; password: string }
export type Registration = Credentials & { ownerName: string; shopName: string; acceptedTerms: boolean }
export type Session = { user: { id: string; email: string; ownerName: string | null; role: 'OWNER' | 'STAFF' }; shop: { id: string; name: string; isDemo: boolean } }
export interface AuthApi {
  login(credentials: Credentials): Promise<void>
  register(data: Registration): Promise<void>
  demo(): Promise<void>
  me(): Promise<Session>
  /** Đổi mật khẩu của mình; các phiên khác bị thoát. */
  changePassword(body: { currentPassword: string; newPassword: string }): Promise<void>
  logout(): void
}
