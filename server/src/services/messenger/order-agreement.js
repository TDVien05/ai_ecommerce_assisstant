// The quote asks the customer to reply "Đồng ý". A plain reply of that kind confirms the order
// without the model. Anything with a change, a question or a "no" goes to the model instead.
import { normalizeProductText } from '../../lib/productText.js'

const opening = '(?:(?:da|vang|uh|um|ok|oke|okay) )*'
const speaker = '(?:(?:toi|em|minh|anh|chi|tui) )?'
const agreement = '(?:dong y|chot don|chot|xac nhan(?: dat)?(?: don)?)'
const ending = '(?: (?:dat don|dat hang|dat|mua|don|nhe|nha|a|shop|nhe shop|luon))*'
const pattern = new RegExp(`^${opening}${speaker}${agreement}${ending}$`)

export function isOrderAgreement(text) {
  if (typeof text !== 'string' || text.length > 60 || text.includes('?')) return false
  const plain = normalizeProductText(text.normalize('NFC')).replace(/[^a-z0-9]+/g, ' ').trim()
  return pattern.test(plain)
}
