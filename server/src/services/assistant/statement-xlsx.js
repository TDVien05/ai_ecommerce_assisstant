import { appError } from '../../errors/index.js'
import { readXlsxRows } from '../../lib/xlsx.js'
import { parseStatementRows } from './statement.js'

const invalid = (message) => appError('INVALID_STATEMENT', message)

const messages = {
  XLSX_INVALID: 'Tệp XLSX không hợp lệ.',
  XLSX_UNSAFE: 'Tệp XLSX không an toàn hoặc vượt giới hạn giải nén.',
  XLSX_UNREADABLE: 'Không đọc được tệp XLSX.',
  XLSX_NO_SHEET: 'Tệp XLSX không có trang tính hợp lệ.',
  XLSX_TOO_LARGE: 'Mỗi tệp tối đa 100 dòng dữ liệu và 30 cột.',
  XLSX_UNSUPPORTED_CELL: 'Tệp XLSX chỉ được chứa giá trị trực tiếp; không hỗ trợ công thức hoặc đối tượng nhúng.',
}

export async function parseStatementXlsx(buffer) {
  let rows
  let warnings
  try {
    ({ rows, warnings } = await readXlsxRows(buffer, { maxRows: 100, maxColumns: 30 }))
  } catch (error) {
    throw invalid(messages[error?.code] ?? 'Không đọc được tệp XLSX.')
  }
  const result = parseStatementRows(rows)
  result.warnings.push(...warnings)
  return result
}
