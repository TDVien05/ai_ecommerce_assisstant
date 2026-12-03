import * as gate from '../../services/messenger/gate.service.js'
import * as send from '../../services/messenger/send.service.js'
import * as inbox from '../../services/messenger/inbox.service.js'
import * as care from '../../services/messenger/care.service.js'
import * as orderRequests from '../../services/orders/order-request.service.js'
import { notFound } from '../../errors/index.js'

/**
 * The shop owner's switches on one conversation: the bot (`ai_paused`, honoured by
 * gate.service.js) and care after a completed order.
 */
export async function updateConversation(req, res) {
  const { shopId, role } = req.auth
  const { aiPaused, careEnabled } = req.body
  const missing = () => notFound('Không tìm thấy hội thoại của cửa hàng này.')
  let conversation
  // Care goes first: it is the switch a staff account may not use.
  if (careEnabled !== undefined) {
    conversation = await care.setCareEnabled(shopId, req.params.id, careEnabled, role)
    if (!conversation) throw missing()
  }
  if (aiPaused !== undefined) {
    conversation = await gate.setBotPaused(shopId, req.params.id, aiPaused)
    if (!conversation) throw missing()
  }
  res.json({ conversation: { id: conversation.id, aiPaused: conversation.ai_paused, careEnabled: conversation.care_enabled } })
}

export async function deleteConversation(req, res) {
  await inbox.deleteConversation(req.auth.shopId, req.params.id)
  res.sendStatus(204)
}

export async function markCareSeen(req, res) {
  await care.markCareSeen(req.auth.shopId, req.params.id)
  res.sendStatus(204)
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
  res.json(await inbox.getMessages(req.auth.shopId, req.params.id, req.query))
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
