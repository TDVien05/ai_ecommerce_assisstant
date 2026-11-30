import * as customers from '../../repositories/messenger/customer.repository.js'
import * as shops from '../../repositories/shop/shop.repository.js'
import { connectedPage } from './connection.service.js'
import { readUserProfile } from './graph.client.js'
import { publishMessengerChange } from './inbox-events.js'

const pending = new Set()
const MAX_PENDING = 8

function profileName(profile) {
  return [profile?.first_name, profile?.last_name]
    .filter((name) => typeof name === 'string')
    .map((name) => name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 80))
    .filter(Boolean).join(' ') || null
}

function profilePicture(raw) {
  if (typeof raw !== 'string' || raw.length > 2048) return null
  try {
    const url = new URL(raw)
    const metaCdn = url.hostname.endsWith('.fbcdn.net') || url.hostname.endsWith('.fbsbx.com')
      || url.hostname === 'fbcdn-profile-a.akamaihd.net'
    const authParam = [...url.searchParams.keys()].some((key) => /^(access_token|input_token|appsecret_proof)$/i.test(key))
    return metaCdn && url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.hash && !authParam
      ? url.href : null
  } catch {
    return null
  }
}

export async function refreshCustomerProfile(shopId, conversationId, { pageId, brokenVersion } = {}) {
  const shop = await shops.findByIdWithToken(shopId)
  const page = connectedPage(shop)
  if (!page || (pageId && pageId !== page.pageId)) return false
  const scope = { pageId: page.pageId, encryptedToken: shop.fb_page_token }
  const claim = await customers.claimMessengerProfile(shopId, { conversationId, brokenVersion, ...scope })
  if (!claim) return false
  const profile = await readUserProfile(claim.psid, page.token).catch(() => null)
  const name = profileName(profile)
  const picture = profilePicture(profile?.profile_pic)
  if (!name && !picture) return false
  const stored = await customers.storeMessengerProfile(shopId, {
    ...scope, customerId: claim.id, attemptedAt: claim.attempted_at, name, picture,
  })
  if (stored) publishMessengerChange(shopId, conversationId, 'profile')
  return stored
}

export function scheduleProfileRefresh(shopId, conversationId, options) {
  const key = `${shopId}:${conversationId}`
  if (pending.size >= MAX_PENDING || pending.has(key)) return
  pending.add(key)
  setImmediate(() => {
    refreshCustomerProfile(shopId, conversationId, options)
      .catch(() => {})
      .finally(() => pending.delete(key))
  })
}

export async function reportProfileImageError(shopId, conversationId, version) {
  if (await customers.clearBrokenMessengerImage(shopId, conversationId, version)) {
    publishMessengerChange(shopId, conversationId, 'profile')
    scheduleProfileRefresh(shopId, conversationId, { brokenVersion: version })
  }
}
