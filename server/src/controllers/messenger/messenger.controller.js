import * as gate from '../../services/messenger/gate.service.js'
import * as send from '../../services/messenger/send.service.js'
import * as inbox from '../../services/messenger/inbox.service.js'
import * as orderRequests from '../../services/orders/order-request.service.js'
import { notFound } from '../../errors/index.js'

/**
 * The shop owner's control over the bot on one conversation.
 * `ai_paused` already exists in the schema and is honoured by gate.service.js; this is the API
 * that lets the dashboard flip it without a SQL statement.
 */
export async function setPaused(req, res) {
  const conversation = await gate.setBotPaused(req.auth.shopId, req.params.id, req.body.aiPaused)
  if (!conversation) throw notFound('Không tìm thấy hội thoại của cửa hàng này.')
  res.json({ conversation: { id: conversation.id, aiPaused: conversation.ai_paused } })
}

export async function approveDraft(req, res) {
  const draft = await send.approveDraft(req.auth.shopId, req.params.id, {
    ownerId: req.auth.userId, content: req.body?.content,
  })
  res.json({ draft })
}

export async function rejectDraft(req, res) {
  const draft = await send.rejectDraft(req.auth.shopId, req.params.id)
  res.json({ draft })
}

export async function listConversations(req, res) {
  res.json({ items: await inbox.getConversations(req.auth.shopId, req.validatedQuery) })
}

export async function reportProfileImageError(req, res) {
  await inbox.reportProfileImageError(req.auth.shopId, req.params.id, req.body.version)
  res.sendStatus(204)
}

export async function listMessages(req, res) {
  res.json({ items: await inbox.getMessages(req.auth.shopId, req.params.id) })
}

export async function sendOwnerMessage(req, res) {
  res.json({ draft: await send.sendOwnerMessage(req.auth, req.params.id, req.body) })
}

export async function retryFailedMessage(req, res) {
  res.json({ draft: await send.retryFailedMessage(req.auth, req.params.id) })
}

export async function listOrderRequests(req, res) {
  res.json({ items: await orderRequests.listOrderRequests(req.auth.shopId, req.params.id) })
}

export async function approveOrderRequest(req, res) {
  res.json(await orderRequests.approveOrderRequest(req.auth, req.params.id))
}

export async function rejectOrderRequest(req, res) {
  res.json(await orderRequests.rejectOrderRequest(req.auth, req.params.id))
}
