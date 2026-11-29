import * as shops from '../../repositories/shop/shop.repository.js'
import { latestMessengerReceipt } from '../../repositories/webhook/webhookEvent.repository.js'
import { withTransaction } from '../../repositories/database.js'
import { decryptSecret, encryptSecret, isEncryptionConfigured, maskSecret } from '../../lib/secrets.js'
import { appError, forbidden } from '../../errors/index.js'
import { verifyOwnerPassword } from '../auth/owner-password.js'
import { readPageIdentity } from './graph.client.js'

function canConnect(shop) {
  return !shop.is_demo && shop.fb_page_id !== shops.TEMPLATE_PAGE_ID
}

/** Only use a shop's own configured Page and an authenticated ciphertext envelope. */
export function connectedPage(shop) {
  if (!shop || !canConnect(shop) || !shop.fb_page_id || !shop.fb_page_token) return null
  try {
    const token = decryptSecret(shop.fb_page_token)
    return token?.trim() ? { pageId: shop.fb_page_id, token } : null
  } catch {
    return null
  }
}

async function status(shop) {
  const canConfigure = canConnect(shop)
  const connection = connectedPage(shop)
  const hasToken = canConfigure && Boolean(shop.fb_page_token)
  return {
    connected: Boolean(connection),
    hasToken,
    tokenMask: connection ? maskSecret(connection.token) : hasToken ? '****' : null,
    pageIdMask: canConfigure ? maskSecret(shop.fb_page_id) : null,
    lastMessageAt: connection ? await latestMessengerReceipt(shop.id, connection.pageId) : null,
    canConfigure,
    encryptionConfigured: isEncryptionConfigured(),
  }
}

async function findShop(shopId) {
  const shop = await shops.findByIdWithToken(shopId)
  if (!shop) throw appError('SHOP_NOT_FOUND')
  return shop
}

export async function getConnection(shopId) {
  return status(await findShop(shopId))
}

async function verifyChange(auth, password) {
  const previous = await findShop(auth.shopId)
  if (!canConnect(previous)) throw forbidden('Cửa hàng dùng thử không thể kết nối Messenger.')
  await verifyOwnerPassword(auth, password)
  return previous
}

async function saveConnection(shopId, update) {
  let updated
  try {
    updated = await shops.saveMessengerConnection(shopId, update)
  } catch (error) {
    if (error.code === '23505' && error.constraint === 'shops_fb_page_id_key') {
      throw appError('CONFLICT', 'Page ID đã được kết nối với một cửa hàng khác.')
    }
    // A database failure on this statement must never reach the request logger with its parameters.
    throw appError('INTERNAL_ERROR', 'Không cập nhật được kết nối Messenger. Bạn thử lại sau.')
  }
  if (!updated) throw appError('CONFLICT', 'Kết nối đã thay đổi. Bạn tải lại cài đặt rồi thử lại.')
  return status(updated)
}

export async function setConnection(auth, { pageId, accessToken, password }) {
  const previous = await verifyChange(auth, password)
  if (!isEncryptionConfigured()) {
    throw appError('NOT_CONFIGURED', 'Máy chủ chưa có APP_ENCRYPTION_KEY để lưu mã truy cập Messenger.')
  }
  const identity = await readPageIdentity(accessToken)
  if (identity !== pageId) throw appError('BAD_REQUEST', 'Page access token không khớp với Page ID.')
  return saveConnection(auth.shopId, { previous, pageId, encryptedToken: encryptSecret(accessToken) })
}

export async function disconnect(auth, { password }) {
  const previous = await verifyChange(auth, password)
  return saveConnection(auth.shopId, { previous, pageId: null, encryptedToken: null })
}

/** Convert pre-existing plaintext once a server with an encryption key starts. */
export async function migrateLegacyPageTokens() {
  if (!isEncryptionConfigured()) return
  await withTransaction(async (db) => {
    const legacy = await shops.listLegacyPageTokens(db)
    for (const row of legacy) {
      await shops.replaceLegacyPageToken(row.id, row.fb_page_token, encryptSecret(row.fb_page_token), db)
    }
  })
}
