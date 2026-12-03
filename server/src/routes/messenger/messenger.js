import { Router } from 'express'
import * as controller from '../../controllers/messenger/messenger.controller.js'
import * as validator from '../../validators/messenger/messenger.validator.js'

// Messenger owner actions, mounted under /api/messenger after requireAuth.
export const messengerRouter = Router()

messengerRouter.get('/conversations', validator.inboxQuery, controller.listConversations)
messengerRouter.post('/conversations/:id/profile-image-error', validator.conversationId, validator.profileImageBody, controller.reportProfileImageError)
messengerRouter.get('/conversations/:id/messages', validator.conversationId, validator.timelineQuery, controller.listMessages)
messengerRouter.post('/conversations/:id/messages', validator.conversationId, validator.sendBody, controller.sendOwnerMessage)

messengerRouter.patch(
  '/conversations/:id',
  validator.conversationId,
  validator.conversationBody,
  controller.updateConversation,
)
messengerRouter.delete('/conversations/:id', validator.conversationId, controller.deleteConversation)
messengerRouter.post('/conversations/:id/care/seen', validator.conversationId, validator.rejectBody, controller.markCareSeen)

messengerRouter.post('/drafts/:id/approve', validator.draftId, validator.approveBody, controller.approveDraft)
messengerRouter.post('/drafts/:id/reject', validator.draftId, validator.rejectBody, controller.rejectDraft)
messengerRouter.post('/drafts/:id/retry', validator.draftId, validator.rejectBody, controller.retryFailedMessage)

messengerRouter.get('/conversations/:id/order-requests', validator.conversationId, controller.listOrderRequests)
messengerRouter.post('/order-requests/:id/approve', validator.orderRequestId, validator.rejectBody, controller.approveOrderRequest)
messengerRouter.post('/order-requests/:id/reject', validator.orderRequestId, validator.rejectBody, controller.rejectOrderRequest)
