import 'dotenv/config'
import { z } from 'zod'

// Empty strings in .env are treated as "not set".
const optional = z.preprocess((v) => (v === '' ? undefined : v), z.string().optional())

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  // Comma-separated list of allowed browser origins, e.g. "https://flowy.vientruong.site,http://localhost:5173".
  // Trailing slashes are stripped because the browser's Origin header never has one.
  CORS_ORIGIN: z.string().default('http://localhost:5173')
    .transform((v) => v.split(',').map((o) => o.trim().replace(/\/+$/, '')).filter(Boolean)),
  SERVE_CLIENT_DIR: optional,
  PUBLIC_BASE_URL: optional,

  DATABASE_URL: z.string().min(1),
  // Most DB connections one server process holds; SQL and TypeORM share this one pool.
  DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  JWT_SECRET: z.string().min(8),
  DEMO_EMAIL: optional,
  DEMO_PASSWORD: optional,
  // Password of the demo accounts in scripts/seed-accounts.js; checked there, so a bad value never stops the server.
  SEED_ACCOUNTS_PASSWORD: optional,
  // How long a demo shop copy lives before the hourly cleanup removes it.
  DEMO_SHOP_TTL_HOURS: z.coerce.number().int().positive().default(24),
  // Encrypts Page tokens at rest (optional until the deploy milestone).
  APP_ENCRYPTION_KEY: optional,
  // Enable only after the sensitive approval flow has passed its full validation.
  ASSISTANT_SENSITIVE_ENABLED: z.preprocess((v) => (v === '' || v === undefined ? 'false' : v), z.enum(['true', 'false'])).transform((v) => v === 'true'),
  PROACTIVE_ENABLED: z.preprocess((v) => (v === '' || v === undefined ? 'true' : v), z.enum(['true', 'false'])).transform((v) => v === 'true'),
  PROACTIVE_AI_DAILY_LIMIT: z.coerce.number().int().nonnegative().default(3),

  // Meta Messenger (required from M1)
  FB_APP_ID: z.preprocess((v) => v === '' ? undefined : v, z.string().regex(/^\d+$/).optional()),
  FB_APP_SECRET: optional,
  FB_VERIFY_TOKEN: optional,
  GRAPH_API_VERSION: z.string().default('v23.0'),
  MESSENGER_AUTO_SEND_ENABLED: z.preprocess((v) => v === '' || v === undefined ? 'false' : v, z.enum(['true', 'false'])).transform((v) => v === 'true'),
  // Automatic replies per Vietnam day. An empty value keeps the default; 0 sends nothing automatically.
  MESSENGER_AUTO_SEND_CONVERSATION_LIMIT: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().nonnegative().default(3)),
  MESSENGER_AUTO_SEND_SHOP_LIMIT: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().nonnegative().default(30)),

  // Ordering through the Messenger bot. Off: the bot has no ordering tools at all.
  MESSENGER_AUTO_ORDER_ENABLED: z.preprocess((v) => v === '' || v === undefined ? 'false' : v, z.enum(['true', 'false'])).transform((v) => v === 'true'),
  // Orders made without the owner, per shop and Vietnam day; past it, orders wait for approval.
  MESSENGER_AUTO_ORDER_SHOP_LIMIT: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().nonnegative().default(30)),

  // SePay (required from M4)
  SEPAY_WEBHOOK_API_KEY: optional,
  // HMAC-SHA256 secret for SePay webhooks (recommended over the API key).
  SEPAY_WEBHOOK_SECRET: optional,
  // HMAC key for the in-app simulator webhook (/webhooks/sim).
  SIM_WEBHOOK_SECRET: optional,

  // AI, OpenAI-compatible chat completions (required from M2)
  AI_BASE_URL: optional,
  AI_API_KEY: optional,
  AI_MODEL: optional,
  // Per-role models; each falls back to AI_MODEL when empty (see services/ai/config.js).
  AI_MODEL_AGENT: optional,
  AI_MODEL_CLASSIFY: optional,
  AI_MODEL_BOT: optional,
  AI_MODEL_VISION: optional,
  AI_MODEL_FRAUD: optional,
  // true → scripted mock, never calls the provider.
  AI_MOCK: z.preprocess((v) => (v === '' || v === undefined ? 'false' : v), z.enum(['true', 'false'])).transform((v) => v === 'true'),
  AI_DAILY_RUN_LIMIT: z.coerce.number().int().positive().default(50),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(30000),
  ASSISTANT_HISTORY_TOKENS: z.preprocess((v) => v === '' ? undefined : v, z.coerce.number().int().min(18).default(6000)),
  ASSISTANT_MESSAGE_TOKENS: z.preprocess((v) => v === '' ? undefined : v, z.coerce.number().int().min(9).default(1500)),
  AI_CONTEXT_LIMIT_TOKENS: z.preprocess((v) => v === '' ? undefined : v, z.coerce.number().int().positive().default(32000)),
  ASSISTANT_SNAPSHOT_ENABLED: z.preprocess((v) => v === '' ? undefined : v, z.enum(['true', 'false']).default('true')).transform((v) => v === 'true'),
  ASSISTANT_SNAPSHOT_TOKENS: z.preprocess((v) => v === '' ? undefined : v, z.coerce.number().int().positive().default(700)),
  ASSISTANT_MEMORY_TOKENS: z.preprocess((v) => v === '' ? undefined : v, z.coerce.number().int().positive().default(600)),
  ASSISTANT_SUMMARY_TOKENS: z.preprocess((v) => v === '' ? undefined : v, z.coerce.number().int().positive().default(700)),
  ASSISTANT_SUMMARY_DAILY_LIMIT: z.preprocess((v) => v === '' ? undefined : v, z.coerce.number().int().nonnegative().default(20)),

  // Receiving bank account (VietQR)
  BANK_CODE: z.string().default('MB'),
  BANK_ACCOUNT_NUMBER: optional,
  BANK_ACCOUNT_NAME: optional,
}).superRefine(({ NODE_ENV, JWT_SECRET }, ctx) => {
  // Production must not run with a short or sample signing key (the repo is public).
  if (NODE_ENV !== 'production') return
  if (JWT_SECRET.trim().length < 32 || /change-?me/i.test(JWT_SECRET)) {
    ctx.addIssue({
      code: 'custom',
      path: ['JWT_SECRET'],
      message: 'In production, use a random value of at least 32 characters, not a sample value',
    })
  }
})

const parsed = schema.safeParse(process.env)

if (!parsed.success) {
  // Print only variable names and issues, never values.
  console.error('Invalid environment variables:')
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.')}: ${issue.message}`)
  }
  process.exit(1)
}

export const env = Object.freeze(parsed.data)
