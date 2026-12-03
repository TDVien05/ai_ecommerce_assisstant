import { forbidden } from '../errors/index.js'

// Everything a staff account may call, relative to /api. Anything not listed is owner-only,
// so a new route stays closed to staff until it is added here.
const ID = '[0-9a-fA-F-]{36}'
const route = (method, path) => [method, new RegExp(`^${path.replaceAll(':id', ID)}/?$`)]

export const STAFF_ROUTES = [
  route('GET', '/orders'),
  route('GET', '/orders/:id'),
  route('GET', '/orders/:id/payment'),
  route('PATCH', '/orders/:id/status'), // cancelling stays owner-only (order.service)
  route('GET', '/products'),
  route('GET', '/products/:id'), // cost removed in product.service
  route('GET', '/alerts'),
  route('GET', '/alerts/:id'),
  route('GET', '/messenger/conversations'),
  route('POST', '/messenger/conversations/:id/profile-image-error'),
  route('GET', '/messenger/conversations/:id/messages'),
  route('POST', '/messenger/conversations/:id/messages'),
  route('PATCH', '/messenger/conversations/:id'),
  route('POST', '/messenger/drafts/:id/(approve|reject|retry)'),
  route('GET', '/messenger/conversations/:id/order-requests'),
  route('POST', '/messenger/order-requests/:id/(approve|reject)'),
]

export const staffMay = (method, path) =>
  STAFF_ROUTES.some(([allowed, pattern]) => allowed === method && pattern.test(path))

export function staffGate(req, _res, next) {
  if (req.auth.role === 'OWNER' || staffMay(req.method, req.path)) return next()
  next(forbidden('Tài khoản nhân viên không dùng được chức năng này.'))
}
