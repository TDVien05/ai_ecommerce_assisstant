import { loadAccount as load } from '../services/auth/auth.service.js'

/** Runs after requireAuth: the account must still exist, be enabled and match the token. Sets req.auth.role. */
export async function loadAccount(req, _res, next) {
  req.auth.role = await load(req.auth, req.tokenVersion)
  next()
}
