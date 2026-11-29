import { appendFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

if (process.env.NODE_ENV !== 'test') throw new Error('The Messenger test double requires NODE_ENV=test')

const fetchNetwork = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
  if (url.hostname !== 'graph.facebook.com') return fetchNetwork(input, init)
  const access = new Headers(init?.headers).get('Authorization')
  const pageId = /^Bearer flowy-e2e-page-(\d+)-[a-f0-9-]+$/.exec(access ?? '')?.[1]
  if (url.pathname.endsWith('/me') && url.searchParams.get('fields') === 'id' && pageId) return Response.json({ id: pageId })
  if (pageId && url.pathname.endsWith(`/${pageId}/messages`) && init?.method === 'POST') {
    const sent = { pageId, ...JSON.parse(init.body) }
    await appendFile('/shared/messenger-sent.jsonl', JSON.stringify(sent) + '\n')
    return Response.json({ message_id: randomUUID() })
  }
  return Response.json({ error: { code: 190 } }, { status: 400 })
}
