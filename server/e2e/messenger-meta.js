import { appendFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

if (process.env.NODE_ENV !== 'test') throw new Error('The Messenger test double requires NODE_ENV=test')

const fetchNetwork = globalThis.fetch
const registeredPages = new Set()
const registrationAttempts = new Set()
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
  if (url.hostname !== 'graph.facebook.com') return fetchNetwork(input, init)
  const access = new Headers(init?.headers).get('Authorization')
  const pageId = /^Bearer flowy-e2e-page-(\d+)-[a-f0-9-]+$/.exec(access ?? '')?.[1]
  const appAuthorized = !access && url.searchParams.get('access_token') === `${process.env.FB_APP_ID}|${process.env.FB_APP_SECRET}`
  if (url.pathname.endsWith('/debug_token') && appAuthorized) {
    const target = /^flowy-e2e-page-(\d+)-[a-f0-9-]+$/.exec(url.searchParams.get('input_token') ?? '')?.[1]
    return Response.json({ data: target ? {
      app_id: process.env.FB_APP_ID, profile_id: target, is_valid: true, expires_at: 0,
      scopes: ['pages_messaging', 'pages_manage_metadata'],
    } : { is_valid: false } })
  }
  const subscribedPage = /\/(\d+)\/subscribed_apps$/.exec(url.pathname)?.[1]
  if (subscribedPage && init?.method === 'DELETE' && appAuthorized) {
    return Response.json({ success: registeredPages.delete(subscribedPage) })
  }
  if (subscribedPage && subscribedPage === pageId) {
    const fields = ['messages', 'messaging_postbacks']
    if (init?.method === 'POST' && url.searchParams.get('subscribed_fields') === fields.join(',')) {
      if (!registrationAttempts.has(pageId)) {
        registrationAttempts.add(pageId)
        return Response.json({ error: { code: 200 } }, { status: 400 })
      }
      registeredPages.add(pageId)
      return Response.json({ success: true })
    }
    if (registeredPages.has(pageId)) return Response.json({ data: [{ id: process.env.FB_APP_ID, subscribed_fields: fields }] })
  }
  if (url.pathname.endsWith('/me') && url.searchParams.get('fields') === 'id' && pageId) return Response.json({ id: pageId })
  if (pageId && /\/\d+$/.test(url.pathname) && url.searchParams.get('fields') === 'first_name,last_name,profile_pic') {
    return Response.json({ first_name: 'Minh', last_name: 'Anh', profile_pic: 'https://test.fbcdn.net/profile.png' })
  }
  if (pageId && url.pathname.endsWith(`/${pageId}/messages`) && init?.method === 'POST') {
    const sent = { pageId, ...JSON.parse(init.body) }
    await appendFile('/shared/messenger-sent.jsonl', JSON.stringify(sent) + '\n')
    return Response.json({ message_id: randomUUID() })
  }
  return Response.json({ error: { code: 190 } }, { status: 400 })
}
