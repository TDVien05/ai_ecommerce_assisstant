import { redactStatementText } from '../../../lib/sensitiveText.js'

const privateLine = /(?<![\p{L}\p{N}_])(?:mật\s*khẩu|mat\s*khau|password|passcode|api[_ -]?key|mã\s*truy\s*cập|access[_ -]?token|token|secret|địa\s*chỉ|dia\s*chi|số\s*nhà|giao\s*(?:đến|tới))\s*(?:[:=–-]\s*)?[^\r\n]*/giu
const phone = /(?<![\p{L}\p{N}_-])(?:\+?84|0)(?:[ .()-]*\d){8,10}(?![\p{L}\p{N}_-]|\s*(?:₫|đồng))/giu
const street = /(?<![\p{L}\p{N}_])\d{1,5}(?:\/\d{1,5})*\s+(?:đường|phố|hẻm|ngõ)\s+[^\r\n,;]*/giu
const separatedAccount = /(?<![\p{L}\p{N}_])(?:số\s*tài\s*khoản|tài\s*khoản|tai\s*khoan|bank\s*account|account|stk)\s*[:#=]?\s*(?:\d[ .-]*){5,32}/giu
const email = /[\w.+-]+@[\w.-]+\.[a-z]{2,}/giu
const credential = /(?:\bBearer\s+\S+|\b(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)[\w-]{8,}|\beyJ[\w-]{5,}\.[\w-]+\.[\w-]+)/giu

export function cleanHistoryText(value) {
  if (typeof value !== 'string') return ''
  return redactStatementText(value.normalize('NFC'))
    .replace(privateLine, '[đã ẩn thông tin riêng]')
    .replace(separatedAccount, '[đã ẩn tài khoản] ')
    .replace(phone, '[đã ẩn điện thoại]')
    .replace(street, '[đã ẩn địa chỉ]')
    .replace(email, '[đã ẩn email]')
    .replace(credential, '[đã ẩn mã truy cập]')
    .trim()
}
