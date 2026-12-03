// Input of the /api/staff routes.
import { z } from 'zod'
import { validate } from '../validate.js'
import { email, newPassword } from '../auth/auth.validator.js'

const message = 'Vui lòng kiểm tra tên, email và dùng mật khẩu từ 8 ký tự, tối đa 72 byte.'

export const staffId = validate(z.object({ id: z.string().uuid() }).strict(), 'params', 'Mã nhân viên không hợp lệ.')
export const create = validate(z.object({ name: z.string().trim().min(1).max(120), email, password: newPassword }).strict(), 'body', message)
export const update = validate(z.object({ disabled: z.boolean() }).strict(), 'body', 'Yêu cầu không hợp lệ.')
export const resetPassword = validate(z.object({ password: newPassword }).strict(), 'body', message)
