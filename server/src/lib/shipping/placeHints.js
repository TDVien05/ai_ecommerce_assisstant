// Place names that point to one current province. They only produce a question the customer must
// answer; the server never fills in a province from them.
import { normalizeProductText } from '../productText.js'

const HCM = 'TP. Hồ Chí Minh'

// Provinces merged by Article 1 of Resolution 202/2025/QH15 → the unit they are now part of.
const formerProvinces = {
  'Hà Giang': 'Tuyên Quang', 'Yên Bái': 'Lào Cai', 'Bắc Kạn': 'Thái Nguyên', 'Vĩnh Phúc': 'Phú Thọ',
  'Hòa Bình': 'Phú Thọ', 'Bắc Giang': 'Bắc Ninh', 'Thái Bình': 'Hưng Yên', 'Hải Dương': 'Hải Phòng',
  'Hà Nam': 'Ninh Bình', 'Nam Định': 'Ninh Bình', 'Quảng Bình': 'Quảng Trị', 'Quảng Nam': 'Đà Nẵng',
  'Kon Tum': 'Quảng Ngãi', 'Bình Định': 'Gia Lai', 'Ninh Thuận': 'Khánh Hòa', 'Đắk Nông': 'Lâm Đồng',
  'Bình Thuận': 'Lâm Đồng', 'Phú Yên': 'Đắk Lắk', 'Bà Rịa - Vũng Tàu': HCM, 'Vũng Tàu': HCM,
  'Bình Dương': HCM, 'Bình Phước': 'Đồng Nai', 'Long An': 'Tây Ninh', 'Sóc Trăng': 'Cần Thơ',
  'Hậu Giang': 'Cần Thơ', 'Bến Tre': 'Vĩnh Long', 'Trà Vinh': 'Vĩnh Long', 'Tiền Giang': 'Đồng Tháp',
  'Bạc Liêu': 'Cà Mau', 'Kiên Giang': 'An Giang',
}

// Former districts of Ho Chi Minh City and Hanoi. Names also used elsewhere or common as street
// names are left out, and most need the word "quận" in front.
const districts = [
  [/\b(?:quan|q) ?(?:1[0-2]|[1-9])\b/u, HCM],
  [/\bthu duc\b/u, HCM],
  [/\b(?:quan|q) (?:binh thanh|go vap|phu nhuan)\b/u, HCM],
  [/\b(?:quan|q) (?:cau giay|hoan kiem|dong da|thanh xuan|hoang mai|long bien|tay ho)\b/u, 'Hà Nội'],
]

const clean = (text) => normalizeProductText(String(text ?? '').normalize('NFC')).replace(/[^a-z0-9]+/g, ' ')
const hints = [
  ...districts,
  ...Object.entries(formerProvinces).map(([former, current]) => [new RegExp(`\\b${clean(former).trim()}\\b`, 'u'), current]),
]

/** The province the texts point to, or null when they point to none or to more than one. */
export function suggestProvince(texts) {
  const found = new Set()
  for (const text of texts) {
    // "đường Bình Dương" is a street, not the province.
    const plain = clean(text).replace(/\b(?:duong|pho|ngo|hem) [a-z]+ [a-z]+\b/gu, ' ')
    for (const [pattern, province] of hints) if (pattern.test(plain)) found.add(province)
  }
  return found.size === 1 ? [...found][0] : null
}
