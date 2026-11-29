// One-off Messenger history backfill. Run once when a Page is first connected:
//
//   cd server
//   npm run backfill:messenger -- --shop <shop-uuid> [--dry-run]
//   npm run backfill:messenger -- --page <fb-page-id> [--dry-run]
//
// Live messages do NOT need this: they arrive on /webhooks/messenger. See
// docs/MESSENGER.md. Meta only lets you read the 20 most recent messages of a conversation.
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { closeDatabase } from '../src/config/database.js'
import { AppError, appError } from '../src/errors/index.js'
import { findByPageId } from '../src/repositories/shop/shop.repository.js'
import { backfillShop } from '../src/services/messenger/history.service.js'

const cliOptions = {
  shop: { type: 'string' },
  page: { type: 'string' },
  'dry-run': { type: 'boolean', default: false },
  'max-conversations': { type: 'string' },
  'max-per-conversation': { type: 'string' },
}
const count = z.coerce.number().int().positive().optional()
const argsSchema = z.object({
  shop: z.uuid().optional(),
  page: z.string().regex(/^\d+$/).optional(),
  'dry-run': z.boolean(),
  'max-conversations': count,
  'max-per-conversation': count,
}).refine(({ shop, page }) => Boolean(shop || page))
const invalidArgs = () => appError('BAD_REQUEST', 'Dùng --shop <shop-uuid> hoặc --page <fb-page-id>, kèm --dry-run, --max-conversations hoặc --max-per-conversation nếu cần.')

function readArgs(argv) {
  let values
  try {
    values = parseArgs({ args: argv, options: cliOptions }).values
  } catch {
    // Do not print invalid arguments, which may contain credentials.
    throw invalidArgs()
  }
  const parsed = argsSchema.safeParse(values)
  if (!parsed.success) throw invalidArgs()
  return parsed.data
}

async function main() {
  const args = readArgs(process.argv.slice(2))
  const shopId = args.shop ?? (await findByPageId(args.page))?.id
  if (!shopId) throw appError('SHOP_NOT_FOUND', 'Không tìm thấy cửa hàng đã kết nối Trang Facebook này.')

  const stats = await backfillShop(shopId, {
    expectedPageId: args.page,
    dryRun: args['dry-run'],
    maxConversations: args['max-conversations'],
    maxPerConversation: args['max-per-conversation'],
  })

  console.log(
    `${args['dry-run'] ? 'Kiểm tra' : 'Xong'}: ${stats.conversations} hội thoại, ` +
      `${args['dry-run'] ? 'có thể nhập' : 'đã lưu'} ${stats.saved}, bỏ qua ${stats.skipped}, ` +
      `quá hạn 20 tin ${stats.expired}, lỗi ${stats.failed}.`,
  )
}

main()
  .finally(closeDatabase)
  .catch((error) => {
    console.error('Nhập lịch sử Messenger thất bại:', error instanceof AppError ? error.message : 'Lỗi máy chủ.')
    process.exitCode = 1
  })
