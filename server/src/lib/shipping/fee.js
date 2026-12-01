// Mock shipping fee (docs/tools.md, section 3.2). These figures were made up by the project:
// they are not the price list of GHN or any carrier. Money is integer VND.
// Change SHIPPING_FEE_VERSION whenever the table or the formula changes; orders store it.
import { findProvince, regionOf } from './provinces.js'

export const SHIPPING_FEE_VERSION = 'mock-v1'
export const MAX_SHIPPING_ITEMS = 20
const INCLUDED_ITEMS = 2

export const SHIPPING_ZONES = Object.freeze({
  Z1: Object.freeze({ base: 22000, extraItem: 3000 }),
  Z2: Object.freeze({ base: 30000, extraItem: 4000 }),
  Z3: Object.freeze({ base: 38000, extraItem: 5000 }),
  Z4: Object.freeze({ base: 45000, extraItem: 6000 }),
})

/** Z1 same province, Z2 same region, Z3 involves the centre, Z4 north to south. */
function zoneOf(origin, destination) {
  if (origin === destination) return 'Z1'
  const regions = [regionOf(origin), regionOf(destination)]
  if (regions[0] === regions[1]) return 'Z2'
  return regions.includes('central') ? 'Z3' : 'Z4'
}

/**
 * @returns {{ ok: true, zone: string, fee: number, quantity: number, version: string, origin: string, destination: string }
 *   | { ok: false, reason: 'unknown_origin'|'unknown_destination'|'invalid_quantity'|'too_many_items' }}
 */
export function quoteShipping({ from, to, quantity }) {
  const origin = findProvince(from)
  if (!origin) return { ok: false, reason: 'unknown_origin' }
  const destination = findProvince(to)
  if (!destination) return { ok: false, reason: 'unknown_destination' }
  if (!Number.isSafeInteger(quantity) || quantity < 1) return { ok: false, reason: 'invalid_quantity' }
  if (quantity > MAX_SHIPPING_ITEMS) return { ok: false, reason: 'too_many_items' }
  const zone = zoneOf(origin, destination)
  const { base, extraItem } = SHIPPING_ZONES[zone]
  const fee = base + Math.max(0, quantity - INCLUDED_ITEMS) * extraItem
  return { ok: true, zone, fee, quantity, version: SHIPPING_FEE_VERSION, origin, destination }
}
