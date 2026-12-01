// The 34 provinces and cities after the 2025 reorganisation, grouped into the three regions the
// mock shipping fee uses (docs/tools.md, section 3.2). The grouping exists only for that formula.
import { normalizeProductText } from '../productText.js'

const REGIONS = Object.freeze({
  north: [
    'Hà Nội', 'Hải Phòng', 'Bắc Ninh', 'Cao Bằng', 'Điện Biên', 'Hưng Yên', 'Lai Châu', 'Lạng Sơn',
    'Lào Cai', 'Ninh Bình', 'Phú Thọ', 'Quảng Ninh', 'Sơn La', 'Thái Nguyên', 'Tuyên Quang',
  ],
  central: [
    'Huế', 'Đà Nẵng', 'Thanh Hóa', 'Nghệ An', 'Hà Tĩnh', 'Quảng Trị', 'Quảng Ngãi', 'Gia Lai',
    'Đắk Lắk', 'Khánh Hòa', 'Lâm Đồng',
  ],
  south: ['TP. Hồ Chí Minh', 'Cần Thơ', 'Đồng Nai', 'Tây Ninh', 'Vĩnh Long', 'Đồng Tháp', 'Cà Mau', 'An Giang'],
})

export const PROVINCE_NAMES = Object.freeze(Object.values(REGIONS).flat())

const regionByName = new Map(Object.entries(REGIONS).flatMap(([region, names]) => names.map((name) => [name, region])))

const HO_CHI_MINH = 'TP. Hồ Chí Minh'
// Only other ways to write a current name. Names from before the reorganisation are not mapped:
// the customer is asked again instead of the server guessing.
const aliases = [['ho chi minh', HO_CHI_MINH], ['hcm', HO_CHI_MINH], ['tphcm', HO_CHI_MINH]]
const lookup = new Map([...PROVINCE_NAMES.map((name) => [normalizeProductText(name), name]), ...aliases])

const key = (value) => normalizeProductText(String(value ?? '').normalize('NFC')).replace(/\./g, ' ').replace(/\s+/g, ' ').trim()

/** The canonical province name, or null when the input is not exactly one of the current names. */
export function findProvince(value) {
  const text = key(value)
  if (!text) return null
  const bare = text.replace(/^(?:thanh pho|tinh|tp) /, '')
  for (const candidate of [text, bare]) {
    const found = lookup.get(candidate) ?? lookup.get(candidate.replace(/^tp /, 'tp. '))
    if (found) return found
  }
  return null
}

export const regionOf = (name) => regionByName.get(name) ?? null

/** True when one of the texts names this province, in any accepted spelling. */
export function provinceMentioned(texts, name) {
  const spellings = [key(name), ...aliases.filter(([, target]) => target === name).map(([alias]) => alias)]
  return texts.some((text) => {
    const padded = ` ${key(text).replace(/[^a-z0-9]+/g, ' ')} `
    return spellings.some((spelling) => padded.includes(` ${spelling} `))
  })
}
