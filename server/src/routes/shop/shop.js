import { Router } from 'express'
import * as controller from '../../controllers/shop/shop.controller.js'
import * as validator from '../../validators/shop/shop.validator.js'

// Payment credentials of the caller's shop. Mounted under /api/shop after requireAuth.
export const shopRouter = Router()

shopRouter.get('/', controller.getShop)
shopRouter.get('/provinces', controller.listProvinces)
shopRouter.put('/', validator.updateShop, controller.updateShop)
shopRouter.post('/verify-password', validator.verifyPassword, controller.verifyPassword)

shopRouter.get('/payment', controller.getPaymentConfig)
shopRouter.put('/payment', validator.setPaymentSecret, controller.setPaymentSecret)
shopRouter.delete('/payment', controller.clearPaymentSecret)

shopRouter.get('/messenger', controller.getMessengerConnection)
shopRouter.put('/messenger', validator.setMessengerConnection, controller.setMessengerConnection)
shopRouter.post('/messenger/retry-webhook', controller.retryMessengerWebhook)
shopRouter.get('/messenger/reply-mode', controller.getMessengerReplyMode)
shopRouter.put('/messenger/reply-mode', validator.changeMessengerReplyMode, controller.changeMessengerReplyMode)
shopRouter.post('/messenger/disconnect', validator.disconnectMessenger, controller.disconnectMessenger)
