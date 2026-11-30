import { env } from '../../config/env.js'
import { appError, forbidden } from '../../errors/index.js'
import { withTransaction } from '../../repositories/database.js'
import * as shops from '../../repositories/shop/shop.repository.js'
import { recordReplyModeChange } from '../../repositories/messenger/messengerReplyModeAudit.repository.js'
import { verifyOwnerPassword } from '../auth/owner-password.js'

export function canSetReplyMode(shop) {
  return Boolean(shop && !shop.is_demo && shop.fb_page_id !== shops.TEMPLATE_PAGE_ID)
}

function view(shop) {
  if (!shop) throw appError('SHOP_NOT_FOUND')
  const canConfigure = canSetReplyMode(shop)
  return {
    autoSend: canConfigure && shop.messenger_auto_send,
    autoSendPayment: canConfigure && shop.messenger_auto_send_payment,
    serverEnabled: env.MESSENGER_AUTO_SEND_ENABLED,
    canConfigure,
  }
}

export async function getReplyMode(shopId) {
  return view(await shops.findMessengerReplyMode(shopId))
}

export async function changeReplyMode(auth, { autoSend, autoSendPayment, password }) {
  return withTransaction(async (db) => {
    const current = await shops.findMessengerReplyMode(auth.shopId, { lock: true }, db)
    const before = view(current)
    if (!before.canConfigure) throw forbidden('Cửa hàng dùng thử không thể đổi chế độ trả lời Messenger.')
    if (autoSendPayment && (!autoSend || !before.autoSend)) {
      throw appError('BAD_REQUEST', 'Bật chế độ tự gửi trước khi bật tự gửi tin thanh toán.')
    }
    if (autoSend === before.autoSend && autoSendPayment === before.autoSendPayment) return before
    if ((autoSend && !before.autoSend) || (autoSendPayment && !before.autoSendPayment)) {
      await verifyOwnerPassword(auth, password, db)
    }
    const after = { autoSend, autoSendPayment }
    if (!await recordReplyModeChange(auth.shopId, auth.userId, before, after, db)) throw forbidden()
    return view(await shops.saveMessengerReplyMode(auth.shopId, after, db))
  })
}
