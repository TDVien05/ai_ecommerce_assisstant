// Reduces the Dorabot old → new commune table to "place name → current province", the only thing
// the shipping flow needs. Run again when the source changes:
//
//   curl -L -o tat-ca.json https://raw.githubusercontent.com/Dorabot-io/sap-nhap-2025/<commit>/data/tat-ca.json
//   node scripts/build-place-index.js tat-ca.json <commit>
//
// Source and licence (CC BY 4.0): THIRD_PARTY_LICENSES/dorabot-sap-nhap-2025-LICENSE.md.
import { readFileSync, writeFileSync } from 'node:fs'
import { formerProvinces } from '../src/lib/shipping/formerProvinces.js'
import { findProvince, PROVINCE_NAMES } from '../src/lib/shipping/provinces.js'

const [file, commit] = process.argv.slice(2)
if (!file || !/^[0-9a-f]{40}$/.test(commit ?? '')) throw new Error('Usage: node scripts/build-place-index.js <tat-ca.json> <commit sha>')

const { dong: rows } = JSON.parse(readFileSync(file, 'utf8'))
const places = new Map(PROVINCE_NAMES.map((name) => [name, { wards: new Set(), districts: new Set() }]))
const wardName = /^(?:Phường|Xã|Thị trấn|Đặc khu) /u
const districtName = /^(?:Quận|Huyện|Thị xã|Thành phố) /u

for (const row of rows) {
  const province = findProvince(row.tinh_moi)
  if (!province) throw new Error(`Unknown current province: ${row.tinh_moi}`)
  // A cheap check of the third-party copy against the province merges already recorded in this repo.
  const expected = formerProvinces[row.tinh_cu] ?? findProvince(row.tinh_cu)
  if (expected !== province) throw new Error(`Former province ${row.tinh_cu} → ${province}, expected ${expected}`)
  const found = places.get(province)
  // Island districts have no commune below them; their name is kept as a district only.
  for (const name of [row.xa_cu, row.xa_moi]) if (wardName.test(name)) found.wards.add(name.normalize('NFC'))
  if (!districtName.test(row.huyen_cu)) throw new Error(`Unknown district form: ${row.huyen_cu}`)
  found.districts.add(row.huyen_cu.normalize('NFC'))
}

const sorted = (set) => [...set].sort((a, b) => a.localeCompare(b, 'vi'))
const index = {
  source: 'Dorabot (dorabot.io/dia-chi/sap-nhap), chép từ nghị quyết của Ủy ban Thường vụ Quốc hội. CC BY 4.0. Đã rút gọn thành tên địa danh theo tỉnh, thành phố hiện tại.',
  repository: 'https://github.com/Dorabot-io/sap-nhap-2025',
  commit,
  provinces: Object.fromEntries([...places].map(([name, found]) => [name, { districts: sorted(found.districts), wards: sorted(found.wards) }])),
}
writeFileSync(new URL('../src/lib/shipping/places.json', import.meta.url), `${JSON.stringify(index)}\n`)
console.log(`${rows.length} rows → ${[...places.values()].reduce((total, found) => total + found.wards.size + found.districts.size, 0)} names`)
