// Sessions of the central chat. A session is saved when its first message is sent.
import { randomUUID } from 'node:crypto'
import { withTransaction } from '../../repositories/database.js'
import { appError } from '../../errors/index.js'
import * as sessionRepo from '../../repositories/assistant/assistantSession.repository.js'
import * as store from './store.js'
import * as events from './events.js'
import { sessionView } from './view.js'
import { invalidateSnapshot } from './context/snapshot.service.js'

/** What a client sends as the conversation of a message that starts a new session. */
export const NEW_SESSION = 'hub'
const TITLE_LENGTH = 60
const DISCARDED = 'Đã bỏ đề xuất vì phiên chat bị xóa khỏi lịch sử.'

export function sessionTitle(text, fileName) {
  const line = String(text ?? '').replace(/\s+/g, ' ').trim() || (fileName ? `Nhập sao kê ${fileName}` : 'Cuộc trò chuyện')
  const characters = Array.from(line)
  return characters.length > TITLE_LENGTH ? `${characters.slice(0, TITLE_LENGTH - 1).join('').trimEnd()}…` : line
}

export const newSessionId = () => randomUUID()

/** Inside the transaction that saves a user message: creates the session, or marks it as active. */
export async function openSession(shopId, { id, isNew, title }, client) {
  const row = isNew ? await sessionRepo.create(shopId, { id, title }, client) : await sessionRepo.touch(shopId, id, client)
  if (!row) throw appError('NOT_FOUND', 'Không tìm thấy hội thoại hoặc tệp.')
  return sessionView(row)
}

export const publishSession = (shopId, session) => events.publish(shopId, { type: 'session', session })

export async function deleteSession(shopId, id) {
  if (!await sessionRepo.exists(shopId, id)) throw appError('NOT_FOUND', 'Không tìm thấy phiên chat.')
  if (!events.acquire(shopId, id)) throw appError('ASSISTANT_BUSY', 'Phiên này đang xử lý, vui lòng thử lại sau.')
  try {
    await withTransaction(async (client) => {
      if (!await sessionRepo.softDelete(shopId, id, client)) throw appError('NOT_FOUND', 'Không tìm thấy phiên chat.')
      if (await store.discardWaiting(shopId, id, DISCARDED, client)) throw appError('ASSISTANT_BUSY', 'Phiên này đang thực hiện một thay đổi, vui lòng thử lại sau.')
    })
  } finally { events.release(shopId, id) }
  invalidateSnapshot(shopId)
  events.publish(shopId, { type: 'sessionRemoved', sessionId: id })
}
