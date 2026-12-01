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

const subscriptionFields = ['messages', 'messaging_postbacks']
const requiredPermissions = ['pages_messaging', 'pages_manage_metadata']
const metaMessages = {
  10: 'Meta từ chối quyền nhắn tin. Kiểm tra quyền pages_messaging.',
  100: 'Meta không chấp nhận yêu cầu. Kiểm tra Trang và quyền của ứng dụng.',
  190: 'Mã truy cập đã hết hạn, bị thu hồi hoặc không hợp lệ. Hãy tạo mã mới.',
  200: 'Meta từ chối quyền của ứng dụng đối với Trang.',
  551: 'Người nhận hiện không nhận được tin nhắn của Trang.',
  613: 'Meta đang giới hạn số yêu cầu. Bạn thử lại sau.',
  80001: 'Meta đang giới hạn số yêu cầu của Trang. Bạn thử lại sau.',
  80006: 'Meta đang giới hạn số yêu cầu của Trang. Bạn thử lại sau.',
}

function withMetaCode(message, error) {
  if (!Number.isSafeInteger(error?.code)) return message
  const subcode = Number.isSafeInteger(error.error_subcode) ? `/${error.error_subcode}` : ''
  return `${message} (Meta mã ${error.code}${subcode})`
}

function metaFailure(error, fallback) {
  const mapped = Number.isSafeInteger(error?.code) ? metaMessages[error.code] : null
  const message = error?.error_subcode === 2018278
    ? 'Đã quá 24 giờ kể từ tin cuối của khách.'
    : mapped ?? fallback
  return withMetaCode(message, error)
}

export function deliveryFailureMessage(reason) {
  if (reason === 'MODEL_ORDER_TEXT') return 'AI đã tự viết báo giá nên tin đó bị bỏ. Hội thoại được chuyển cho bạn; kiểm tra yêu cầu đặt hàng của khách.'
  if (reason === 'WINDOW_CLOSED') return 'Đã quá 24 giờ kể từ tin cuối của khách.'
  if (reason === 'TOKEN_UNAVAILABLE') return 'Mã truy cập của Trang không dùng được. Hãy nhập lại trong Cấu hình Facebook.'
  const match = /^META_(\d+)(?:\/(\d+))?$/.exec(reason ?? '')
  return match ? metaFailure({ code: Number(match[1]), error_subcode: Number(match[2]) }, 'Meta từ chối gửi tin nhắn.') : null
}

function pageAuthorization(token) {
  if (typeof token !== 'string' || !token.trim()) {
    throw appError('NOT_CONFIGURED', 'Thiếu mã truy cập của Trang Facebook.')
  }
  return { Authorization: `Bearer ${token}` }
}

async function call(path, params, token) {
  const { response, payload } = await requestGraph(path, token, { params })
  if (!response.ok || payload?.error || !payload) {
    // Meta explains permission problems here (e.g. missing pages_messaging or App Review).
    logger.warn(
      { status: response.status },
      'Graph API returned an error',
    )
    throw appError('MESSENGER_API_FAILED', metaFailure(payload?.error, 'Meta từ chối yêu cầu. Kiểm tra quyền của mã truy cập.'))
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
  const { response, payload } = await requestGraph('me', token, { params: { fields: 'id' } })
  if ([400, 401, 403].includes(response.status) && payload?.error?.is_transient !== true && ![4, 17, 613, 80006].includes(payload?.error?.code)) {
    if (missingReadPermission(payload)) {
      throw appError('BAD_REQUEST', 'Page access token thiếu quyền pages_read_engagement (Meta báo mã 100). Bạn tạo mã mới có đủ quyền pages_messaging, pages_manage_metadata, pages_read_engagement rồi lưu lại.')
    }
    throw appError('BAD_REQUEST', metaFailure(payload?.error, 'Meta từ chối mã truy cập của Trang.'))
  }
  if (!response.ok || payload?.error || typeof payload?.id !== 'string') {
    throw appError('MESSENGER_API_FAILED', withMetaCode('Chưa kiểm tra được mã truy cập với Meta. Bạn thử lại sau.', payload?.error))
  }
  return payload.id
}

function appAccessToken() {
  if (!env.FB_APP_ID || !env.FB_APP_SECRET) {
    throw appError('NOT_CONFIGURED', 'Máy chủ cần FB_APP_ID và FB_APP_SECRET để xác minh cấu hình webhook.')
  }
  return `${env.FB_APP_ID}|${env.FB_APP_SECRET}`
}

async function requestGraph(path, token, { params, method = 'GET', appAuth = false } = {}) {
  const headers = appAuth ? undefined : pageAuthorization(token)
  try {
    const url = graphUrl(path, token, params)
    if (appAuth) url.searchParams.set('access_token', token)
    const response = await fetch(url, {
      method, headers, signal: AbortSignal.timeout(TIMEOUT_MS), redirect: 'error',
    })
    return { response, payload: await response.json().catch(() => null) }
  } catch {
    throw appError('MESSENGER_API_FAILED', 'Chưa kết nối được với Meta. Bạn thử lại sau.')
  }
}

function assertAppTokenAccepted(error) {
  if (error?.is_transient !== true && [190, 101, 102].includes(error?.code)) {
    throw appError('NOT_CONFIGURED', withMetaCode('Máy chủ cấu hình sai FB_APP_ID hoặc FB_APP_SECRET.', error))
  }
}

function hasPagePermission(data, scope, pageId) {
  const granular = Array.isArray(data.granular_scopes) ? data.granular_scopes.filter((entry) => entry?.scope === scope) : []
  if (granular.length) {
    return granular.some((entry) => !Array.isArray(entry.target_ids) || entry.target_ids.some((id) => String(id) === pageId))
  }
  return Array.isArray(data.scopes) && data.scopes.includes(scope)
}

async function assertPageIdentity(pageId, token) {
  if (await readPageIdentity(token) !== pageId) {
    throw appError('BAD_REQUEST', 'Page access token không khớp với Page ID. Bạn kiểm tra lại Trang Facebook.')
  }
}

export async function verifyPageToken(pageId, token) {
  if (!env.FB_APP_ID) {
    await assertPageIdentity(pageId, token)
    return { tokenState: 'unverified', expiresAt: null }
  }

  const { response, payload } = await requestGraph('debug_token', appAccessToken(), { params: { input_token: token }, appAuth: true })
  const data = payload?.data
  const error = payload?.error ?? data?.error
  const temporary = withMetaCode('Meta chưa xác minh được mã truy cập. Bạn thử lại sau.', error)
  if (response.status >= 500 || response.status === 429 || error?.is_transient || [4, 17, 613, 80006].includes(error?.code)) {
    throw appError('MESSENGER_API_FAILED', temporary)
  }
  assertAppTokenAccepted(payload?.error)
  if (error?.code === 100 && typeof error.message === 'string' && /(?:does not belong|different app|other app|another app|same app)/i.test(error.message)) {
    throw appError('BAD_REQUEST', withMetaCode('Mã truy cập thuộc ứng dụng Meta khác.', error))
  }
  if (data?.is_valid === false || (response.ok && data?.error?.code === 190)) {
    throw appError('BAD_REQUEST', withMetaCode('Mã truy cập đã hết hạn hoặc bị thu hồi. Hãy tạo mã mới.', error))
  }
  if (!response.ok || error || data?.is_valid !== true || !data.app_id) {
    throw appError('MESSENGER_API_FAILED', temporary)
  }
  if (data.expires_at != null && (!Number.isSafeInteger(data.expires_at) || data.expires_at < 0)) {
    throw appError('MESSENGER_API_FAILED', temporary)
  }
  const expiresAt = data.expires_at ? new Date(data.expires_at * 1000) : null
  if (expiresAt && !Number.isFinite(expiresAt.getTime())) throw appError('MESSENGER_API_FAILED', temporary)
  if (expiresAt && expiresAt <= new Date()) {
    throw appError('BAD_REQUEST', 'Mã truy cập đã hết hạn. Hãy tạo mã mới.')
  }
  if (String(data.app_id) !== env.FB_APP_ID) throw appError('BAD_REQUEST', 'Mã truy cập thuộc ứng dụng Meta khác.')
  if (data.profile_id && String(data.profile_id) !== pageId) {
    throw appError('BAD_REQUEST', 'Mã truy cập thuộc Trang Facebook khác. Bạn kiểm tra lại Page ID.')
  }
  const missing = requiredPermissions.filter((scope) => !hasPagePermission(data, scope, pageId))
  if (missing.length) {
    throw appError('BAD_REQUEST', `Mã truy cập thiếu quyền ${missing.join(', ')} cho Trang. Hãy tạo mã mới có đủ quyền.`)
  }
  if (!data.profile_id) await assertPageIdentity(pageId, token)
  return { tokenState: 'valid', expiresAt }
}

export async function registerPageWebhook(pageId, token) {
  if (!env.FB_APP_ID) throw appError('NOT_CONFIGURED', 'Máy chủ chưa có FB_APP_ID để xác nhận đăng ký webhook.')
  const path = `${encodeURIComponent(pageId)}/subscribed_apps`
  const created = await requestGraph(path, token, { method: 'POST', params: { subscribed_fields: subscriptionFields.join(',') } })
  if (!created.response.ok || created.payload?.error || created.payload?.success !== true) {
    throw appError('MESSENGER_API_FAILED', metaFailure(created.payload?.error, 'Meta chưa đăng ký webhook cho Trang.'))
  }
  const confirmed = await call(path, {}, token)
  const app = Array.isArray(confirmed.data) && confirmed.data.find((item) => String(item?.id) === env.FB_APP_ID)
  if (!Array.isArray(app?.subscribed_fields) || !subscriptionFields.every((field) => app.subscribed_fields.includes(field))) {
    throw appError('MESSENGER_API_FAILED', 'Meta chưa xác nhận đăng ký nhận tin và nút tương tác cho Trang.')
  }
}

export async function removePageWebhook(pageId) {
  const { response, payload } = await requestGraph(`${encodeURIComponent(pageId)}/subscribed_apps`, appAccessToken(), { method: 'DELETE', appAuth: true })
  if (response.status < 500) assertAppTokenAccepted(payload?.error)
  if (!response.ok || payload?.error || payload?.success !== true || payload.messaging_success === false) {
    throw appError('MESSENGER_API_FAILED', metaFailure(payload?.error, 'Meta chưa xác nhận gỡ webhook của Trang.'))
  }
}

export function readUserProfile(psid, token) {
  return call(encodeURIComponent(psid), { fields: 'first_name,last_name,profile_pic' }, token)
}

/** Submit an approved text; an ambiguous response must never be retried. */
export function sendText({ pageId, psid, text, token }) {
  return sendMessage({ pageId, psid, token, message: { text } })
}

/** Meta downloads the image from `imageUrl`; the URL is never logged. */
export function sendImage({ pageId, psid, imageUrl, token }) {
  return sendMessage({ pageId, psid, token, message: { attachment: { type: 'image', payload: { url: imageUrl, is_reusable: false } } } })
}

async function sendMessage({ pageId, psid, message, token }) {
  const headers = { 'Content-Type': 'application/json', ...pageAuthorization(token) }
  let response
  let payload
  try {
    response = await fetch(graphUrl(`${encodeURIComponent(pageId)}/messages`, token), {
      method: 'POST',
      headers,
      body: JSON.stringify({ recipient: { id: psid }, messaging_type: 'RESPONSE', message }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'error',
    })
    payload = await response.json()
  } catch (error) {
    const timeout = error.name === 'TimeoutError' || error.name === 'AbortError'
    return { to: 'UNKNOWN', failureReason: timeout ? 'META_TIMEOUT' : 'META_RESPONSE_UNAVAILABLE' }
  }
  const providerCode = payload?.error?.code
  if ((response.ok || (response.status >= 400 && response.status < 500)) && Number.isSafeInteger(providerCode)) {
    const subcode = payload.error.error_subcode
    const reason = `META_${providerCode}${Number.isSafeInteger(subcode) ? `/${subcode}` : ''}`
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
