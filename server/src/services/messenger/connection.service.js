import * as shops from '../../repositories/shop/shop.repository.js'
import { latestMessengerReceipt } from '../../repositories/webhook/webhookEvent.repository.js'
import { withTransaction } from '../../repositories/database.js'
import { decryptSecret, encryptSecret, isEncryptionConfigured, maskSecret } from '../../lib/secrets.js'
import { AppError, appError, forbidden } from '../../errors/index.js'
import { verifyOwnerPassword } from '../auth/owner-password.js'
import { registerPageWebhook, removePageWebhook, verifyPageToken } from './graph.client.js'

function canConnect(shop) {
  return !shop.is_demo && shop.fb_page_id !== shops.TEMPLATE_PAGE_ID
}

/** Only use a shop's own configured Page and an authenticated ciphertext envelope. */
export function connectedPage(shop) {
  if (!shop || !canConnect(shop) || !shop.fb_page_id || !shop.fb_page_token) return null
  if (shop.fb_page_token_state === 'invalid' || (shop.fb_page_token_expires_at && shop.fb_page_token_expires_at <= new Date())) return null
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
  const saved = hasToken && Boolean(shop.fb_page_id)
  const tokenStatus = saved ? (connection ? shop.fb_page_token_state ?? 'unverified' : 'invalid') : 'none'
  return {
    connected: Boolean(connection),
    hasToken,
    saved,
    tokenStatus,
    webhookStatus: saved ? shop.fb_page_webhook_state ?? 'unverified' : 'none',
    webhookWarning: saved ? shop.fb_page_webhook_error : null,
    tokenMask: connection ? maskSecret(connection.token) : hasToken ? '****' : null,
    pageIdMask: canConfigure ? maskSecret(shop.fb_page_id) : null,
    lastMessageAt: saved ? await latestMessengerReceipt(shop.id, shop.fb_page_id) : null,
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

async function saveConnection(shopId, update, db) {
  let updated
  try {
    updated = await shops.saveMessengerConnection(shopId, update, db)
  } catch (error) {
    if (error.code === '23505' && error.constraint === 'shops_fb_page_id_key') {
      throw appError('CONFLICT', 'Page ID đã được kết nối với một cửa hàng khác.')
    }
    // A database failure on this statement must never reach the request logger with its parameters.
    throw appError('INTERNAL_ERROR', 'Không cập nhật được kết nối Messenger. Bạn thử lại sau.')
  }
  if (!updated) throw appError('CONFLICT', 'Kết nối đã thay đổi. Bạn tải lại cài đặt rồi thử lại.')
  return updated
}

async function withPageLocks(pageIds, callback) {
  // Keep two Flowy sessions from subscribing and removing the same Page at once.
  return withTransaction(async (db) => {
    for (const pageId of [...new Set(pageIds.filter(Boolean))].sort()) {
      if (!await shops.tryMessengerPageLock(pageId, db)) {
        throw appError('CONFLICT', 'Đang cập nhật kết nối của Trang. Bạn thử lại sau.')
      }
    }
    return callback(db)
  })
}

export async function setConnection(auth, { pageId, accessToken, password }) {
  const previous = await verifyChange(auth, password)
  if (!isEncryptionConfigured()) {
    throw appError('NOT_CONFIGURED', 'Máy chủ chưa có APP_ENCRYPTION_KEY để lưu mã truy cập Messenger.')
  }
  const validation = await verifyPageToken(pageId, accessToken)
  const { updated, warning } = await withPageLocks([previous.fb_page_id, pageId], async (db) => {
    const saved = await saveConnection(auth.shopId, { previous, pageId, encryptedToken: encryptSecret(accessToken), ...validation }, db)
    const updated = validation.tokenState === 'valid' ? await subscribe(saved, accessToken, db) : saved
    const warning = previous.fb_page_id && previous.fb_page_id !== pageId ? await disconnectFromMeta(previous.fb_page_id) : null
    return { updated, warning }
  })
  const view = await status(updated)
  if (warning) view.webhookWarning = [view.webhookWarning, warning].filter(Boolean).join(' ')
  return view
}

async function subscribe(shop, token, db) {
  let state = 'registered'
  let message = null
  try {
    await registerPageWebhook(shop.fb_page_id, token)
  } catch (error) {
    state = 'failed'
    message = error instanceof AppError ? error.message : 'Chưa đăng ký được webhook. Bạn thử lại sau.'
  }
  const current = await shops.saveMessengerWebhookState(shop.id, { previous: shop, state, message }, db)
  if (!current) throw appError('CONFLICT', 'Kết nối đã thay đổi. Bạn tải lại cài đặt rồi thử lại.')
  return current
}

export async function retryWebhook(shopId) {
  const previous = await findShop(shopId)
  if (!canConnect(previous)) throw forbidden('Cửa hàng dùng thử không thể kết nối Messenger.')
  if (!previous.fb_page_id) {
    throw appError('BAD_REQUEST', 'Hãy lưu lại mã truy cập hợp lệ trước khi đăng ký webhook.')
  }
  const current = await withPageLocks([previous.fb_page_id], async (db) => {
    const shop = await shops.findByIdWithToken(shopId, db)
    if (shop?.fb_page_id !== previous.fb_page_id || shop.fb_page_token !== previous.fb_page_token) {
      throw appError('CONFLICT', 'Kết nối đã thay đổi. Bạn tải lại cài đặt rồi thử lại.')
    }
    const connection = connectedPage(shop)
    if (!connection || shop.fb_page_token_state !== 'valid') {
      throw appError('BAD_REQUEST', 'Hãy lưu lại mã truy cập hợp lệ trước khi đăng ký webhook.')
    }
    if (shop.fb_page_webhook_state === 'registered') return shop
    return subscribe(shop, connection.token, db)
  })
  return status(current)
}

async function disconnectFromMeta(pageId) {
  try {
    await removePageWebhook(pageId)
    return null
  } catch (error) {
    const detail = error instanceof AppError ? error.message : 'Meta chưa xác nhận gỡ webhook của Trang.'
    return `${detail} Kết nối Trang cũ trong Flowy đã được gỡ. Bạn có thể kiểm tra đăng ký Trang trong Meta.`
  }
}

export async function disconnect(auth, { password }) {
  const previous = await verifyChange(auth, password)
  const { updated, warning } = await withPageLocks([previous.fb_page_id], async (db) => {
    const updated = await saveConnection(auth.shopId, { previous, pageId: null, encryptedToken: null }, db)
    const warning = previous.fb_page_id ? await disconnectFromMeta(previous.fb_page_id) : null
    return { updated, warning }
  })
  const view = await status(updated)
  view.webhookWarning = warning
  return view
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
