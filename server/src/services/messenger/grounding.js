// Advice written by the model may only repeat what the shop recorded about its products. Two checks:
// a word list that needs no model, then a second model call that reads the reply against the data.
// Neither is a proof; a reply that fails or cannot be checked does not go out as written.
import { findByIds } from '../../repositories/products/product.repository.js'
import { chat, loadPrompt, wrapUntrusted } from '../ai/index.js'
import { logger } from '../../lib/logger.js'
import { productFacts } from './product-info.js'

const MAX_FACT_PRODUCTS = 20
const VERIFY_TIMEOUT_MS = 15000

// Accented on purpose: "da" is not "đã" or "dạ", "len" is not "lên", "đỏ" is not "đó".
const descriptiveTerms = [
  // colours
  'đen', 'trắng', 'đỏ', 'xanh', 'vàng', 'hồng', 'tím', 'nâu', 'xám', 'cam', 'be', 'kem', 'bạc',
  // materials
  'cotton', 'da', 'pu', 'len', 'lụa', 'jean', 'kaki', 'canvas', 'polyester', 'nhựa', 'gỗ', 'inox',
  // features
  'chống nước', 'chống thấm', 'chống uv', 'chống xỉn', 'co giãn', 'thấm hút', 'giữ ấm', 'chính hãng',
  'nhập khẩu', 'thủ công', 'handmade', 'cao cấp', 'khóa kéo', 'khoá kéo', 'nhiều ngăn',
]

const normalize = (text) => String(text ?? '').normalize('NFC').toLowerCase().replaceAll('khoá', 'khóa').replace(/\s+/gu, ' ')
const word = (term) => new RegExp(`(?<![\\p{L}\\d])${term}(?![\\p{L}\\d])`, 'u')
const sizeClaim = /(?<![\p{L}\d])size\s+((?:[smlx]{1,4}|\d{2})(?:\s*(?:,|-|–|và|hoặc)\s*(?:[smlx]{1,4}|\d{2}))*)(?![\p{L}\d])/gu

const factText = (item) => normalize([item.name, item.description, item.colors, item.sizes, item.category, ...(item.tags ?? [])]
  .filter(Boolean).join(' | '))

// "Shop chưa ghi màu" says the data is missing. A bare "không" ("không chống nước") is still a claim.
const saysNotRecorded = /(?<!\p{L})(?:chưa ghi|chưa có thông tin|không có thông tin)(?!\p{L})/u
const clauses = /[.!?;,\n]|(?<!\p{L})nhưng(?!\p{L})/u

/** Colours, materials, features and sizes the reply mentions that no listed product records. */
export function ungroundedTerms(content, facts) {
  const reply = content.split(clauses).map(normalize).filter((part) => !saysNotRecorded.test(part)).join(' | ')
  const known = facts.map(factText).join(' | ')
  const found = [...new Set(descriptiveTerms.map(normalize))].filter((term) => word(term).test(reply) && !word(term).test(known))
  for (const [, list] of reply.matchAll(sizeClaim)) {
    for (const size of list.match(/[smlx]{1,4}(?![\p{L}])|\d{2}/gu) ?? []) {
      if (!word(size).test(known)) found.push(`size ${size}`)
    }
  }
  return found
}

/** Current data of every product this turn's tools returned. */
export async function findTurnFacts(shopId, toolCalls, db) {
  const ids = [...new Set(toolCalls.filter((call) => call.ok)
    .flatMap(({ output }) => (Array.isArray(output?.items) ? output.items : []))
    .map((item) => item?.productId).filter(Boolean))].slice(0, MAX_FACT_PRODUCTS)
  if (!ids.length) return []
  return (await findByIds(shopId, ids, db)).filter((row) => row.is_active)
    .map((row) => ({ ...productFacts(row), category: row.category, tags: row.tags ?? [] }))
}

const approved = /^\s*(?:```(?:json)?\s*)?\{\s*"supported"\s*:\s*true\s*\}\s*(?:```)?\s*$/u

/** True only when a second model call finds every product statement in the data. Fails closed. */
export async function verifyReply({ shopId, content, facts, complete = chat }) {
  try {
    const result = await complete({
      role: 'classify', temperature: 0, maxTokens: 1500, maxRetries: 0, ctx: { shopId },
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
      messages: [
        { role: 'system', content: loadPrompt('verify') },
        { role: 'user', content: `${wrapUntrusted(JSON.stringify(facts), 'du_lieu_san_pham')}\n${wrapUntrusted(content, 'cau_tra_loi')}` },
      ],
    })
    return approved.test(result?.message?.content ?? '')
  } catch {
    logger.warn({ shopId }, 'bot reply could not be verified')
    return false
  }
}
