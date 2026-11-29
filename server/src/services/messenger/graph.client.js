// Graph API client for Messenger history. The only file that talks to Meta.
// Free API, no SDK: plain fetch, exactly like services/ai/client.js talks to the LLM.
import { env } from '../../config/env.js'
import { logger } from '../../lib/logger.js'
import { createHmac } from 'node:crypto'
import { appError } from '../../errors/index.js'

const TIMEOUT_MS = 15000
const BASE = () => `https://graph.facebook.com/${env.GRAPH_API_VERSION}`

/** appsecret_proof = HMAC-SHA256(token, app secret). Meta accepts it always and requires it when
 * the app has "Require App Secret" switched on. */
export function appSecretProof(token, secret = env.FB_APP_SECRET) {
  return secret ? createHmac('sha256', secret).update(token).digest('hex') : null
}

function graphUrl(path, token, params = {}) {
  const url = new URL(`${BASE()}/${path}`)
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
  }
  const proof = appSecretProof(token)
  if (proof) url.searchParams.set('appsecret_proof', proof)
  return url
}

/** Meta's own error code and message, shortened, with anything token-like removed. */
export function metaErrorDetail(payload) {
  const error = payload?.error
  if (!error || typeof error !== 'object') return ''
  const code = Number.isSafeInteger(error.code) ? `mã ${error.code}${Number.isSafeInteger(error.error_subcode) ? '/' + error.error_subcode : ''}` : ''
  const text = typeof error.message === 'string' ? error.message.replace(/[A-Za-z0-9_-]{30,}/g, '[đã ẩn]').slice(0, 200) : ''
  return [code, text].filter(Boolean).join(': ')
}

function pageAuthorization(token) {
  if (typeof token !== 'string' || !token.trim()) {
    throw appError('NOT_CONFIGURED', 'Thiếu mã truy cập của Trang Facebook.')
  }
  return { Authorization: `Bearer ${token}` }
}

async function call(path, params, token) {
  const headers = pageAuthorization(token)
  const url = graphUrl(path, token, params ?? {})
  let response
  try {
    response = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error' })
  } catch {
    logger.warn('Graph API request failed')
    throw appError('MESSENGER_API_FAILED', 'Không gọi được Graph API của Meta.')
  }

  const payload = await response.json().catch(() => null)
  if (!response.ok || payload?.error) {
    // Meta explains permission problems here (e.g. missing pages_messaging or App Review).
    logger.warn(
      { status: response.status },
      'Graph API returned an error',
    )
    const detail = metaErrorDetail(payload)
    throw appError('MESSENGER_API_FAILED', `Meta từ chối yêu cầu${detail ? ` (${detail})` : ''}. Kiểm tra quyền của Page access token.`)
  }
  return payload
}

/** Meta refuses to read the Page behind a token that was issued without pages_read_engagement. */
function missingReadPermission(payload) {
  const error = payload?.error
  return error?.code === 100 && String(error.message).includes('pages_read_engagement')
}

/** Read the identity named by the access token itself. */
export async function readPageIdentity(token) {
  const headers = pageAuthorization(token)
  let response
  let payload
  try {
    response = await fetch(graphUrl('me', token, { fields: 'id' }), {
      headers,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    })
    payload = await response.json()
  } catch {
    throw appError('MESSENGER_API_FAILED', 'Chưa kiểm tra được mã truy cập với Meta. Bạn thử lại sau.')
  }
  if ([400, 401, 403].includes(response.status) && payload?.error?.is_transient !== true) {
    if (missingReadPermission(payload)) {
      throw appError('BAD_REQUEST', 'Page access token thiếu quyền pages_read_engagement (Meta báo mã 100). Bạn tạo mã mới có đủ quyền pages_messaging, pages_manage_metadata, pages_read_engagement rồi lưu lại.')
    }
    const detail = metaErrorDetail(payload)
    throw appError('BAD_REQUEST', `Meta từ chối mã truy cập${detail ? ` (${detail})` : ''}. Bạn kiểm tra lại Page access token.`)
  }
  if (!response.ok || payload?.error || typeof payload?.id !== 'string') {
    throw appError('MESSENGER_API_FAILED', 'Chưa kiểm tra được mã truy cập với Meta. Bạn thử lại sau.')
  }
  return payload.id
}

/** Submit an approved text; an ambiguous response must never be retried. */
export async function sendText({ pageId, psid, text, token }) {
  const headers = { 'Content-Type': 'application/json', ...pageAuthorization(token) }
  let response
  let payload
  try {
    response = await fetch(graphUrl(`${encodeURIComponent(pageId)}/messages`, token), {
      method: 'POST',
      headers,
      body: JSON.stringify({ recipient: { id: psid }, messaging_type: 'RESPONSE', message: { text } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    })
    payload = await response.json()
  } catch (error) {
    const timeout = error.name === 'TimeoutError' || error.name === 'AbortError'
    return { to: 'UNKNOWN', failureReason: timeout ? 'META_TIMEOUT' : 'META_RESPONSE_UNAVAILABLE' }
  }
  const providerCode = payload?.error?.code
  if (response.status >= 400 && response.status < 500 && Number.isSafeInteger(providerCode)) {
    const reason = payload.error.error_subcode === 2018278 ? 'WINDOW_CLOSED' : `META_${providerCode}`
    return { to: 'FAILED', failureReason: reason }
  }
  const metaId = payload?.message_id
  if (response.ok && !payload?.error && typeof metaId === 'string' && metaId.trim()) {
    return { to: 'SENT', metaId }
  }
  return { to: 'UNKNOWN', failureReason: 'META_UNCONFIRMED' }
}

/**
 * Conversations of a Page, newest first, with their participants.
 * GET /{page-id}/conversations?platform=messenger&fields=participants,updated_time
 */
export async function listConversations({ pageId, token, limit = 25 }) {
  const payload = await call(
    `${pageId}/conversations`,
    { platform: 'messenger', fields: 'participants,updated_time', limit },
    token,
  )
  return payload?.data ?? []
}

/**
 * Message ids of one conversation, newest first.
 * GET /{conversation-id}?fields=messages
 */
export async function listMessageIds({ conversationId, token }) {
  const payload = await call(conversationId, { fields: 'messages' }, token)
  return payload?.messages?.data ?? []
}

/**
 * Content of one message.
 * GET /{message-id}?fields=id,created_time,from,to,message
 */
export async function getMessage({ messageId, token }) {
  return call(messageId, { fields: 'id,created_time,from,to,message' }, token)
}
