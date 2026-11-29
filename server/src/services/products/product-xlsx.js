// Parse a product spreadsheet. Expected first row (any order, accents optional):
// Tên sản phẩm, Mã hàng, Mô tả, Giá bán, Giá vốn, Tồn kho, Danh mục, Mùa, Thẻ.
// Every row is validated before the caller writes anything, so a bad row rejects the whole file.
import ExcelJS from 'exceljs'
import { appError } from '../../errors/index.js'
import { readXlsxRows } from '../../lib/xlsx.js'
import { parseSeason } from '../../lib/productText.js'

const MAX_ROWS = 500
const MAX_COLUMNS = 20

const invalid = (message, details) => appError('INVALID_FILE', message, { details })
const messages = {
  XLSX_INVALID: 'Tệp XLSX không hợp lệ.',
  XLSX_UNSAFE: 'Tệp XLSX không an toàn hoặc vượt giới hạn giải nén.',
  XLSX_UNREADABLE: 'Không đọc được tệp XLSX.',
  XLSX_NO_SHEET: 'Tệp XLSX không có trang tính hợp lệ.',
  XLSX_TOO_LARGE: `Mỗi tệp tối đa ${MAX_ROWS} dòng dữ liệu và ${MAX_COLUMNS} cột.`,
  XLSX_UNSUPPORTED_CELL: 'Tệp XLSX chỉ được chứa giá trị trực tiếp; không hỗ trợ công thức hoặc đối tượng nhúng.',
}

const normalize = (value) => String(value).toLocaleLowerCase('vi-VN').normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '')

const COLUMNS = {
  name: ['ten', 'tensanpham', 'tensp', 'sanpham', 'name', 'productname'],
  sku: ['ma', 'mahang', 'masanpham', 'mahanghoa', 'sku', 'code'],
  description: ['mota', 'description', 'ghichu', 'note'],
  price: ['giaban', 'gia', 'price', 'dongia', 'unitprice'],
  cost: ['giavon', 'giagoc', 'gianhap', 'cost'],
  stock: ['tonkho', 'soluong', 'soluongton', 'stock', 'quantity', 'sl'],
  category: ['danhmuc', 'loai', 'nhom', 'phanloai', 'category'],
  season: ['mua', 'muavu', 'muaapdung', 'season'],
  tags: ['the', 'tags', 'tukhoa', 'keywords'],
}

/** "250.000", "250,000", "250000 ₫" → 250000. Decimals and anything else are rejected. */
function parseInteger(value) {
  const raw = String(value).trim().replace(/\s/g, '').replace(/(vnđ|vnd|đồng|dong|₫)/gi, '')
  if (raw === '') return null
  let digits = null
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(raw)) digits = raw.replace(/[.,]/g, '')
  else if (/^\d+$/.test(raw)) digits = raw
  if (digits === null) return null
  const number = Number(digits)
  return Number.isSafeInteger(number) ? number : null
}

/** "áo, mùa đông; giữ ấm" → ['áo', 'mùa đông', 'giữ ấm'], deduplicated. */
function parseTags(value) {
  return [...new Set(String(value).split(/[,;|]/).map((tag) => tag.trim()).filter(Boolean))]
}

function readHeader(row) {
  const cells = row.map(normalize)
  const index = {}
  for (const [field, aliases] of Object.entries(COLUMNS)) {
    const found = cells.findIndex((cell) => aliases.includes(cell))
    if (found !== -1 && index[field] === undefined) index[field] = found
  }
  return index
}

/**
 * Read and validate the file. Returns rows ready for the service, each with its spreadsheet row
 * number so error messages point at the right line.
 */
export async function parseProductXlsx(buffer) {
  let rows
  let rowNumbers
  try {
    ({ rows, rowNumbers } = await readXlsxRows(buffer, { maxRows: MAX_ROWS, maxColumns: MAX_COLUMNS }))
  } catch (error) {
    throw invalid(messages[error?.code] ?? 'Không đọc được tệp XLSX.')
  }
  const header = readHeader(rows[0] ?? [])
  if (header.name === undefined || header.price === undefined) {
    throw invalid('Tệp Excel cần có cột Tên sản phẩm và Giá bán.')
  }

  const items = []
  const errors = []
  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i]
    const sheetRow = rowNumbers[i]
    const cell = (field) => (header[field] === undefined ? '' : (row[header[field]] ?? '').trim())
    const name = cell('name')
    const price = parseInteger(cell('price'))
    const costText = cell('cost')
    const stockText = cell('stock')
    const cost = costText === '' ? 0 : parseInteger(costText)
    const stock = stockText === '' ? 0 : parseInteger(stockText)
    const sku = cell('sku') || null
    const description = cell('description') || null
    const category = cell('category') || null
    const seasonText = cell('season')
    const season = seasonText === '' ? null : parseSeason(seasonText)
    const tags = parseTags(cell('tags'))
    const fail = (field, message) => errors.push({ path: `row ${sheetRow}.${field}`, message })
    const badName = name === '' || name.length > 200
    const badSku = Boolean(sku && sku.length > 100)
    const badDescription = Boolean(description && description.length > 1000)
    const badCategory = Boolean(category && category.length > 40)
    const badSeason = seasonText !== '' && season === undefined
    const badTags = tags.length > 10 || tags.some((tag) => tag.length > 40)
    if (badName) fail('name', 'Tên sản phẩm bắt buộc, tối đa 200 ký tự.')
    if (price === null) fail('price', 'Giá bán phải là số nguyên không âm.')
    if (cost === null) fail('cost', 'Giá vốn phải là số nguyên không âm.')
    if (stock === null) fail('stock', 'Tồn kho phải là số nguyên không âm.')
    if (badSku) fail('sku', 'Mã hàng tối đa 100 ký tự.')
    if (badDescription) fail('description', 'Mô tả tối đa 1.000 ký tự.')
    if (badCategory) fail('category', 'Danh mục tối đa 40 ký tự.')
    if (badSeason) fail('season', 'Mùa phải là Xuân, Hạ, Thu, Đông hoặc Bốn mùa.')
    if (badTags) fail('tags', 'Tối đa 10 thẻ, mỗi thẻ 40 ký tự.')
    if (badName || badSku || badDescription || badCategory || badSeason || badTags
      || price === null || cost === null || stock === null) continue
    items.push({ row: sheetRow, name, sku, description, price, cost, stock, tags, season: season ?? null, category })
  }

  if (errors.length) {
    const first = errors[0]
    const row = /^row (\d+)\./.exec(first.path)?.[1]
    throw invalid(`Dòng ${row ?? '?'}: ${first.message}`, errors)
  }
  if (!items.length) throw invalid('Tệp Excel không có dòng sản phẩm nào.')
  return items
}

/** Header-only workbook users can fill in; kept in sync with COLUMNS above. */
export async function buildProductTemplate() {
  const workbook = new ExcelJS.Workbook()
  const sheet = workbook.addWorksheet('Sản phẩm')
  sheet.addRow(['Tên sản phẩm', 'Mã hàng', 'Mô tả', 'Giá bán', 'Giá vốn', 'Tồn kho', 'Danh mục', 'Mùa', 'Thẻ'])
  sheet.getRow(1).font = { bold: true }
  sheet.columns = [
    { width: 32 }, { width: 16 }, { width: 40 }, { width: 14 }, { width: 14 }, { width: 10 },
    { width: 16 }, { width: 12 }, { width: 32 },
  ]
  return Buffer.from(await workbook.xlsx.writeBuffer())
}
