import * as paymentService from '../../services/shop/payment.service.js'
import * as messenger from '../../services/messenger/connection.service.js'
import * as shopService from '../../services/shop/shop.service.js'
import * as messengerReplyMode from '../../services/messenger/reply-mode.service.js'

/**
 * Payment settings of the caller's own shop. requireAuth already scoped req.auth.
 * The plaintext secret is never returned: only whether it exists and its last 4 characters.
 */
export const getPaymentConfig = async (req, res) => {
  res.json({ payment: await paymentService.getPaymentConfig(req.auth.shopId) })
}

export const setPaymentSecret = async (req, res) => {
  res.json({ payment: await paymentService.setPaymentSecret(req.auth.shopId, req.body) })
}

export const clearPaymentSecret = async (req, res) => {
  res.json({ payment: await paymentService.clearPaymentSecret(req.auth.shopId) })
}

export const getMessengerConnection = async (req, res) => {
  res.json({ messenger: await messenger.getConnection(req.auth.shopId) })
}

export const setMessengerConnection = async (req, res) => {
  res.json({ messenger: await messenger.setConnection(req.auth, req.body) })
}

export const retryMessengerWebhook = async (req, res) => {
  res.json({ messenger: await messenger.retryWebhook(req.auth.shopId) })
}

export const getMessengerReplyMode = async (req, res) => {
  res.json({ replyMode: await messengerReplyMode.getReplyMode(req.auth.shopId) })
}

export const changeMessengerReplyMode = async (req, res) => {
  res.json({ replyMode: await messengerReplyMode.changeReplyMode(req.auth, req.body) })
}

export const disconnectMessenger = async (req, res) => {
  res.json({ messenger: await messenger.disconnect(req.auth, req.body) })
}

export const getShop = async (req, res) => {
  res.json({ shop: await shopService.getShopSettings(req.auth.shopId) })
}

export const listProvinces = (req, res) => {
  res.json({ provinces: shopService.listProvinces() })
}

export const updateShop = async (req, res) => {
  res.json({ shop: await shopService.updateOwnSettings(req.auth, req.body) })
}

/** 204 when the password is right; the settings form enables save only after this succeeds. */
export const verifyPassword = async (req, res) => {
  await shopService.verifyOwnerPasswordForSettings(req.auth, req.body.password)
  res.sendStatus(204)
}
