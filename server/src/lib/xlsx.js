// Safe XLSX reading shared by the statement importer and the product importer.
// A spreadsheet from a user is untrusted: inspect the zip first, refuse formulas and embedded
// objects, and cap rows/columns. Callers translate the `code` on the thrown error into a user message.
import ExcelJS from 'exceljs'
import yauzl from 'yauzl'

const UNPACK_LIMIT = 12 * 1024 * 1024
const ENTRY_LIMIT = 4 * 1024 * 1024

export const XLSX_INVALID = 'XLSX_INVALID'
export const XLSX_UNSAFE = 'XLSX_UNSAFE'
export const XLSX_UNREADABLE = 'XLSX_UNREADABLE'
export const XLSX_NO_SHEET = 'XLSX_NO_SHEET'
export const XLSX_TOO_LARGE = 'XLSX_TOO_LARGE'
export const XLSX_UNSUPPORTED_CELL = 'XLSX_UNSUPPORTED_CELL'

const failure = (code) => { const error = new Error(code); error.code = code; return error }

async function inspectArchive(buffer) {
  await new Promise((resolve, reject) => yauzl.fromBuffer(buffer, { lazyEntries: true, validateEntrySizes: true }, (error, zip) => {
    if (error) return reject(failure(XLSX_INVALID))
    let total = 0
    let count = 0
    let finished = false
    const fail = () => { if (finished) return; finished = true; zip.close(); reject(failure(XLSX_UNSAFE)) }
    zip.on('error', fail)
    zip.on('end', () => { if (!finished) { finished = true; resolve() } })
    zip.on('entry', (entry) => {
      const name = entry.fileName.toLowerCase()
      if (++count > 500 || entry.uncompressedSize > ENTRY_LIMIT || total + entry.uncompressedSize > UNPACK_LIMIT
        || (entry.generalPurposeBitFlag & 1) || name.includes('..') || name.includes('vbaproject')
        || name.startsWith('xl/externallinks/') || name.startsWith('xl/embeddings/') || name === 'xl/connections.xml') return fail()
      if (name.endsWith('/')) return zip.readEntry()
      zip.openReadStream(entry, (err, stream) => {
        if (err) return fail()
        let size = 0
        stream.on('data', (chunk) => { size += chunk.length; if (size > ENTRY_LIMIT || total + size > UNPACK_LIMIT) { stream.destroy(); fail() } })
        stream.on('error', fail)
        stream.on('end', () => { if (finished) return; total += size; zip.readEntry() })
      })
    })
    zip.readEntry()
  }))
}

function cellText(cell) {
  const value = cell.value
  if (value === null || value === undefined) return ''
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? '' : value.toISOString().slice(0, 10)
  if (typeof value === 'string' || typeof value === 'number') return String(value)
  // Do not evaluate formulas or trust cached formula results, hyperlinks or rich objects.
  throw failure(XLSX_UNSUPPORTED_CELL)
}

/**
 * Read the first worksheet as arrays of display text, skipping fully empty rows.
 * `maxRows` counts data rows, so a sheet may hold at most `maxRows + 1` rows (header first).
 */
export async function readXlsxRows(buffer, { maxRows = 100, maxColumns = 30, maxSheets = 10 } = {}) {
  await inspectArchive(buffer)
  const workbook = new ExcelJS.Workbook()
  try { await workbook.xlsx.load(buffer) } catch { throw failure(XLSX_UNREADABLE) }
  if (!workbook.worksheets.length || workbook.worksheets.length > maxSheets) throw failure(XLSX_NO_SHEET)
  const sheet = workbook.worksheets[0]
  if (sheet.rowCount > maxRows + 1 || sheet.columnCount > maxColumns) throw failure(XLSX_TOO_LARGE)
  const rows = []
  const rowNumbers = []
  for (let i = 1; i <= sheet.rowCount; i += 1) {
    const row = sheet.getRow(i)
    const values = []
    for (let column = 1; column <= sheet.columnCount; column += 1) values.push(cellText(row.getCell(column)))
    if (values.some((value) => value.trim())) { rows.push(values); rowNumbers.push(i) }
  }
  return {
    rows,
    rowNumbers,
    warnings: workbook.worksheets.length > 1 ? ['Chỉ đọc trang tính đầu tiên.'] : [],
  }
}
