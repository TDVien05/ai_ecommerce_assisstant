import { env } from '../../config/env.js'

/** What a shop is still missing before the bot may take orders. Empty when it is ready. */
export function missingSetup(shop) {
  const missing = []
  if (!shop?.bank_code || !shop.bank_account_number) missing.push('bank')
  if (!shop?.dispatch_province) missing.push('dispatch_province')
  // Without a webhook secret a transfer is never confirmed and a paid order would expire.
  if (!shop?.sepay_webhook_secret && !env.SEPAY_WEBHOOK_SECRET) missing.push('sepay')
  return missing
}
