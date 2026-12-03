// Downloads the picture a customer sent through Messenger. The URL comes from a signed webhook but
// is still treated as untrusted: only Meta's file hosts, only images, bounded in size and time.
// The URL is never logged.
const HOSTS = ['.fbcdn.net', '.fbsbx.com']
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const TIMEOUT_MS = 10000

export function isMessengerFileUrl(value) {
  let url
  try { url = new URL(value) } catch { return false }
  return url.protocol === 'https:' && !url.username && !url.port && HOSTS.some((host) => url.hostname.endsWith(host))
}

/** The file address in a stored customer picture message (`[image] <url>`), only from Meta's hosts. */
export function imageUrlOf(content) {
  const url = /^\[image\] (https:\/\/\S+)$/.exec(String(content ?? ''))?.[1]
  return url && isMessengerFileUrl(url) ? url : null
}

/** A data URL for the vision model, or null when the file cannot be used. */
export async function downloadImage(value) {
  if (!isMessengerFileUrl(value)) return null
  try {
    const response = await fetch(value, { redirect: 'error', signal: AbortSignal.timeout(TIMEOUT_MS) })
    const type = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (!response.ok || !TYPES.has(type) || Number(response.headers.get('content-length') ?? 0) > MAX_IMAGE_BYTES) return null
    const chunks = []
    let size = 0
    for await (const chunk of response.body) {
      size += chunk.length
      if (size > MAX_IMAGE_BYTES) return null
      chunks.push(chunk)
    }
    return size ? `data:${type};base64,${Buffer.concat(chunks).toString('base64')}` : null
  } catch {
    return null
  }
}
