// Mirrors the SQL function flowy_norm() from db/migrations/008_product_search.sql.
// Compare normalised values on both sides: "Áo khoác" and "ao khoac" must match.
export function normalizeProductText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ')
    .trim()
}

export const SEASONS = Object.freeze(['xuan', 'ha', 'thu', 'dong', 'bon_mua'])

const seasonAliases = {
  xuan: 'xuan',
  ha: 'ha',
  he: 'ha',
  thu: 'thu',
  dong: 'dong',
  bonmua: 'bon_mua',
  quanhnam: 'bon_mua',
  canam: 'bon_mua',
}

/** "Đông", "mùa đông", "bon mua" → the stored key; unknown values return undefined. */
export function parseSeason(value) {
  const key = normalizeProductText(value).replace(/\s+/g, '')
  return seasonAliases[key] ?? seasonAliases[key.replace(/^mua/, '')]
}
