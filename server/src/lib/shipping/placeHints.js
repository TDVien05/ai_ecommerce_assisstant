// Place names in a customer's words that point to current provinces. They only produce a question
// the customer must answer; the server never fills in a province from them. Commune and district
// names come from places.json (scripts/build-place-index.js), so no address leaves the server.
import { readFileSync } from 'node:fs'
import { normalizeProductText } from '../productText.js'
import { formerProvinces } from './formerProvinces.js'
import { findProvince, PROVINCE_NAMES } from './provinces.js'

const HCM = 'TP. Hồ Chí Minh'

// Names customers write without "quận" or "phường" that still point to one place. Quận 2 and
// Quận 9 joined Thủ Đức before the table in places.json was drawn up.
const shortForms = [
  [/\bquan (?:1[0-2]|[1-9])\b/u, HCM],
  [/\bthu duc\b/u, HCM],
  [/\bquan (?:binh thanh|go vap|phu nhuan)\b/u, HCM],
  [/\bquan (?:cau giay|hoan kiem|dong da|thanh xuan|hoang mai|long bien|tay ho)\b/u, 'Hà Nội'],
]

const clean = (text) => normalizeProductText(String(text ?? '').normalize('NFC')).replace(/[^a-z0-9]+/g, ' ').trim()

const abbreviations = { p: 'phuong', q: 'quan', h: 'huyen', tt: 'thi tran', tx: 'thi xa', tp: 'thanh pho' }
const typeWords = new Set(['phuong', 'xa', 'thi tran', 'dac khu', 'quan', 'huyen', 'thi xa', 'thanh pho', 'tinh'])
const MAX_NAME_WORDS = 6

/** "phuong long binh" → provinces with a unit of that type and name. */
const typed = new Map()
const former = new Map()
/** "thanh pho ha noi": a current province written in full. */
const current = new Map()
const add = (map, key, province) => map.set(key, (map.get(key) ?? new Set()).add(province))

const { provinces } = JSON.parse(readFileSync(new URL('./places.json', import.meta.url), 'utf8'))
for (const [province, { districts, wards }] of Object.entries(provinces)) {
  for (const name of [...districts, ...wards]) add(typed, clean(name), province)
}
for (const [name, province] of Object.entries(formerProvinces)) {
  add(former, clean(name), province)
  for (const type of ['tinh', 'thanh pho']) add(typed, `${type} ${clean(name)}`, province)
}
for (const name of PROVINCE_NAMES) {
  const bare = clean(name).replace(/^tp /, '')
  for (const type of ['tinh', 'thanh pho']) add(current, `${type} ${bare}`, name)
}

/** A current province named on its own, as in "…, Đồng Nai nhé shop". */
function standaloneProvince(segment) {
  const text = segment.replace(/^(?:(?:o|tai|ve|giao|ship|den) )+/u, '').replace(/(?: (?:nhe|nha|a|shop|ban|oi))+$/u, '')
  return findProvince(text)
}

// Words that only look like a unit type once accents are removed: "quần" (trousers), "quán" (shop).
// They may still be part of a name, such as "Quán Thánh".
const lookalike = /^(?:quần|quán|quản|xá|xả|xạ|xà|huyền|phượng)$/u
const accented = /[ăâđêôơưàảãáạằẳẵắặầẩẫấậèẻẽéẹềểễếệìỉĩíịòỏõóọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵ]/u

/** The words of one part of a text, without accents, and which of them cannot start a unit name. */
function wordsOf(segment, typedWithAccents) {
  const raw = segment.replace(/(?<!\p{L})([pq])(\d{1,2})(?![\p{L}\d])/gu, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  const words = raw.map(clean)
  // In a text typed with accents, "xa" without one means "far", not "xã".
  const blocked = raw.map((word, index) => lookalike.test(word)
    || (typedWithAccents && word === 'xa' && words[index - 1] !== 'thi' && words[index + 1] !== 'lo'))
  // "đường Bình Dương" is a street, not the province. "thành phố Thủ Đức" is a city, and
  // "Bình Dương" and "Hải Dương" are names, not streets.
  const street = (index) => ['ngo', 'hem'].includes(words[index])
    || (words[index] === 'duong' && !['binh', 'hai'].includes(words[index - 1]))
    || (words[index] === 'pho' && words[index - 1] !== 'thanh')
    || (words[index] === 'lo' && words[index - 1] === 'xa')
  for (let index = 0; index < words.length; index += 1) {
    if (!street(index) || !/^[a-z]+$/.test(words[index + 1] ?? '') || !/^[a-z]+$/.test(words[index + 2] ?? '')) continue
    words.fill('|', index, index + 3)
    index += 2
  }
  // "tx" stands for two words; each keeps the flag of the word it came from.
  return words.flatMap((word, index) => (abbreviations[word] ?? word).split(' ').map((part) => ({ word: part, blocked: blocked[index] })))
}

/**
 * Every set of provinces that one part of a text points to. A current province named in full is
 * `weak`: the model passes it on as the province itself, so here it only narrows other places.
 */
function mentionsIn(segment, typedWithAccents) {
  const tokens = wordsOf(segment, typedWithAccents)
  const expanded = tokens.map((token) => token.word)
  const found = []
  for (let start = 0; start < expanded.length; start += 1) {
    let match = null
    for (let length = Math.min(MAX_NAME_WORDS, expanded.length - start); length > 0 && !match; length -= 1) {
      const key = expanded.slice(start, start + length).join(' ')
      const typeFirst = !tokens[start].blocked && (typeWords.has(expanded[start]) || typeWords.has(expanded.slice(start, start + 2).join(' ')))
      const strong = (typeFirst && typed.get(key)) || former.get(key)
      const weak = typeFirst && current.get(key)
      if (strong) match = { set: strong, length }
      else if (weak) match = { set: weak, length, weak: true }
    }
    if (match) {
      found.push(match)
      start += match.length - 1
    }
  }
  const whole = tokens.map((token) => (token.blocked ? '|' : token.word)).join(' ')
  for (const [pattern, province] of shortForms) if (pattern.test(whole)) found.push({ set: new Set([province]) })
  const alone = standaloneProvince(clean(segment))
  if (alone) found.push({ set: new Set([alone]), weak: true })
  return found
}

const intersect = (sets) => [...sets[0]].filter((name) => sets.every((set) => set.has(name)))

/** The provinces one text points to: null when it names no place, empty when its places disagree. */
function candidatesOf(text) {
  const plain = String(text ?? '').normalize('NFC').toLowerCase()
  const found = plain
    // "TP.HCM", "Q.7" and "P.5" are one place each, not two sentences.
    .replace(/(?<!\p{L})(tp|tx|tt|p|q|h)\s*\.\s*/gu, '$1 ')
    .split(/[,;:.!?()|/\n]+|\s[-–]\s/u)
    .filter((part) => clean(part))
    .flatMap((part) => mentionsIn(part, accented.test(plain)))
  if (!found.length) return null
  return { provinces: intersect(found.map((mention) => mention.set)), weak: found.every((mention) => mention.weak) }
}

/**
 * Current provinces the texts point to, most telling text first. The first text naming a place
 * decides; others may only narrow several candidates down, or rule out an older place when a newer
 * text names a different province. Empty when there is nothing to ask.
 */
export function provinceCandidates(texts) {
  let result = null
  let named = null
  for (const found of texts.map(candidatesOf).filter(Boolean)) {
    const { provinces, weak } = found
    if (!result) {
      if (weak) named ??= provinces
      else result = named ? provinces.filter((name) => named.includes(name)) : provinces
    } else if (result.length > 1) {
      const narrowed = result.filter((name) => provinces.includes(name))
      if (narrowed.length) result = narrowed
    }
  }
  return PROVINCE_NAMES.filter((name) => result?.includes(name))
}

/** The one province the texts point to, or null. */
export function suggestProvince(texts) {
  const found = provinceCandidates(texts)
  return found.length === 1 ? found[0] : null
}
