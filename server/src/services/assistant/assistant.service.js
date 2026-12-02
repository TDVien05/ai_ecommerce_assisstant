import { randomUUID } from 'node:crypto'
import { withTransaction } from '../../repositories/database.js'
import { appError } from '../../errors/index.js'
import { logger } from '../../lib/logger.js'
import * as store from './store.js'
import * as events from './events.js'
import { snapshotView } from './view.js'
import { runAgent } from './agent.js'
import { errorReply, interruptedReply, interruptedTask } from './context/history.js'
import { invalidateSnapshot } from './context/snapshot.service.js'
import { startStatement, updateThread } from './threads.js'
import { reserveAgentRun } from './quota.js'
import { redactOwnerText } from '../../lib/sensitiveText.js'
import { loadProactive } from './proactive.service.js'
import { maybeSummarize } from './summary.service.js'
import * as sessionRepo from '../../repositories/assistant/assistantSession.repository.js'
import { NEW_SESSION, newSessionId, openSession, publishSession, sessionTitle } from './sessions.js'
export { deleteSession } from './sessions.js'

const notFound = () => appError('NOT_FOUND', 'Không tìm thấy hội thoại hoặc tệp.')
const activeRuns = new Map()
let shuttingDown = false

export async function snapshot(shopId) {
  const [data, proactive] = await Promise.all([store.loadSnapshot(shopId), loadProactive(shopId)])
  if (!data) throw notFound()
  return { ...snapshotView(data, events.typingFor(shopId)), proactive }
}
export const subscribe = events.subscribe

export async function sendMessage({ shopId, userId }, { conversationId, text, attachments }) {
  if (shuttingDown) throw appError('ASSISTANT_UNAVAILABLE', 'Máy chủ đang khởi động lại. Vui lòng thử lại sau.')
  if (/(?:mật\s*khẩu|mat\s*khau|password|passcode)\s*[:=]/iu.test(text)) throw appError('BAD_REQUEST','Không nhập mật khẩu vào chat. Hãy dùng ô mật khẩu riêng trên thẻ duyệt.')
  const isNew = conversationId === NEW_SESSION
  if (isNew) conversationId = newSessionId()
  if (attachments.length) {
    if (!isNew && !await sessionRepo.exists(shopId, conversationId)) {
      if (await store.threadExists(shopId, conversationId)) throw appError('INVALID_FILE', 'Hãy gửi sao kê tại chat trung tâm.')
      throw notFound()
    }
    const reservation=reserveAgentRun(shopId)
    try {
      const session = await startStatement({shopId,userId},{conversationId,isNew,text,attachments})
      reservation.commit()
      return { conversationId, session }
    } catch(error) { reservation.refund(); throw error }
  }
  if (!events.acquire(shopId, conversationId)) throw appError('ASSISTANT_BUSY', 'Hội thoại đang xử lý, vui lòng thử lại sau.')
  const key = JSON.stringify([shopId, conversationId])
  const controller = new AbortController()
  let complete
  const done = new Promise((resolve) => { complete = resolve })
  activeRuns.set(key, { controller, done })
  const finish = () => { activeRuns.delete(key); events.release(shopId, conversationId); complete() }
  let reservation
  try {
    const inThread = !isNew && await store.threadExists(shopId, conversationId)
    if (!isNew && !inThread && !await sessionRepo.exists(shopId, conversationId)) throw notFound()
    if (controller.signal.aborted) throw appError('ASSISTANT_UNAVAILABLE', 'Máy chủ đang khởi động lại. Vui lòng thử lại sau.')
    reservation=reserveAgentRun(shopId)
    const safeText = redactOwnerText(text)
    const message = { id: randomUUID(), role: 'user', text: safeText, ...(attachments.length ? { files: attachments.map((file) => file.name) } : {}) }
    const session = await withTransaction(async (client) => {
      const opened = inThread ? null : await openSession(shopId, { id: conversationId, isNew, title: sessionTitle(safeText) }, client)
      await store.insertMessage(shopId, conversationId, message, client)
      return opened
    })
    reservation.commit()
    if (session) publishSession(shopId, session)
    events.publish(shopId, { type: 'message', conversationId, message })
    events.publish(shopId, { type: 'typing', conversationId, value: true })
    setImmediate(async () => {
      try {
        if (controller.signal.aborted) return
        const ctx = { shopId, userId, runId: randomUUID() }
        const blocks = await runAgent({ text, ctx, signal: controller.signal, conversationId, currentMessageId: message.id })
        if (controller.signal.aborted) return
        const reply = { id: randomUUID(), role: 'assistant', blocks }
        await withTransaction(async (client) => {
          await store.insertMessage(shopId, conversationId, reply, client, { v: 1, kind: 'answer', tools: ctx.contextTrace })
          if (ctx.pendingStep) await store.createStep(shopId, conversationId, reply.id, ctx.pendingStep, client)
        })
        if (ctx.pendingStep) invalidateSnapshot(shopId)
        events.publish(shopId, { type: 'message', conversationId, message: reply })
        if (!inThread) setImmediate(() => { void maybeSummarize(shopId, conversationId) })
      } catch (err) {
        if (controller.signal.aborted) return
        logger.error({ code: typeof err?.code === 'string' && /^[A-Z0-9_]{1,50}$/.test(err.code) ? err.code : 'UNKNOWN' }, 'Assistant reply failed')
        try {
          const reply = { id: randomUUID(), role: 'assistant', blocks: [{ type: 'text', text: errorReply }] }
          await store.insertMessage(shopId, conversationId, reply, undefined, { v: 1, kind: 'error', tools: [] })
          events.publish(shopId, { type: 'message', conversationId, message: reply })
        } catch { logger.error('Assistant error reply failed') }
      }
      finally { finish(); events.publish(shopId, { type: 'typing', conversationId, value: false }) }
    })
    return { conversationId, ...(session ? { session } : {}) }
  } catch (err) { reservation?.refund(); finish(); throw err }
}

export async function recover() {
  await withTransaction(async (client) => {
    const threads = await store.recoverInterrupted(client)
    for (const thread of threads.rows) {
      const message = { id: randomUUID(), role: 'assistant', blocks: [{ type: 'text', text: interruptedTask }] }
      await store.insertMessage(thread.shop_id, thread.id, message, client, { v: 1, kind: 'system', tools: [] })
      await updateThread(thread.shop_id,thread.id,'done','Tác vụ sao kê bị gián đoạn; mở luồng để xem chi tiết.',client)
    }
    const unanswered = await store.unansweredConversations(client)
    for (const conversation of unanswered) {
      const message = { id: randomUUID(), role: 'assistant', blocks: [{ type: 'text', text: interruptedReply }] }
      await store.insertMessage(conversation.shop_id, conversation.conversation_id, message, client, { v: 1, kind: 'system', tools: [] })
    }
  })
}

export async function interruptActive() {
  shuttingDown = true
  const runs = [...activeRuns.values()]
  for (const run of runs) run.controller.abort()
  await Promise.all(runs.map((run) => run.done))
  await recover()
}
