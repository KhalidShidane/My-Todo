import { z } from 'zod';

// All configuration comes from environment variables, validated once at startup (fail fast).

const bool = (def) =>
  z
    .enum(['true', 'false'])
    .default(def ? 'true' : 'false')
    .transform((v) => v === 'true');
const int = (def, min, max) => z.coerce.number().int().min(min).max(max).default(def);

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: int(5000, 1, 65535),
    MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'must be a mongodb:// or mongodb+srv:// URI'),
    JWT_ACCESS_SECRET: z.string().min(43, 'must be at least 43 characters (256-bit random)'),
    JWT_ACCESS_SECRET_PREVIOUS: z.string().min(43).optional(),
    JWT_ISSUER: z.string().default('my-todo-api'),
    JWT_AUDIENCE: z.string().default('my-todo-web'),
    ACCESS_TOKEN_TTL_SECONDS: int(900, 60, 3600),
    REFRESH_TOKEN_TTL_DAYS: int(7, 1, 30),
    REFRESH_TOKEN_REMEMBER_TTL_DAYS: int(30, 7, 90),
    REFRESH_REUSE_GRACE_SECONDS: int(10, 0, 60),
    BCRYPT_COST: int(12, 4, 14),
    PASSWORD_RESET_TTL_MINUTES: int(30, 10, 120),
    CLIENT_URL: z.string().url(),
    CORS_ORIGINS: z
      .string()
      .min(1)
      .transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),
    COOKIE_SECURE: bool(true),
    TRUST_PROXY: int(1, 0, 10),
    RATE_LIMIT_ENABLED: bool(true),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    EMAIL_TRANSPORT: z.enum(['log', 'smtp']).default('log'),
    EMAIL_FROM: z.string().default('Taskly <no-reply@example.com>'),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: int(587, 1, 65535),
    SMTP_SECURE: bool(false),
    SMTP_USER: z.string().optional(),
    SMTP_PASS: z.string().optional(),
    // AI provider (AI Study Planner). The app runs without these; AI features then report "not configured".
    // Unset → gemini outside production, anthropic in production (resolved in services/ai/aiProvider.js).
    AI_PROVIDER: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.enum(['anthropic', 'gemini', 'none']).optional()),
    // Claude (AI_PROVIDER=anthropic). AI_MODEL and AI_EFFORT apply to Claude only.
    ANTHROPIC_API_KEY: z.string().optional().transform((v) => v?.trim() || undefined),
    AI_MODEL: z.string().trim().min(1).max(100).default('claude-opus-5-5'),
    AI_EFFORT: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).default('medium'),
    // Google Gemini (AI_PROVIDER=gemini).
    GEMINI_API_KEY: z.string().optional().transform((v) => v?.trim() || undefined),
    GEMINI_MODEL: z.string().trim().min(1).max(100).default('gemini-3.6-flash'),
    // Tried in order when the primary model is overloaded, times out, hits its quota or is missing.
    GEMINI_FALLBACK_MODELS: z.string().default('gemini-3.5-flash-lite').transform((v) => v.split(',').map((m) => m.trim()).filter(Boolean)).refine((list) => list.length <= 3 && list.every((m) => m.length <= 100), 'at most 3 comma-separated model codes'),
    // Deadline per model attempt (Google's minimum is 10 s).
    GEMINI_TIMEOUT_MS: int(150000, 10000, 300000),
    GEMINI_THINKING_LEVEL: z.enum(['low', 'medium', 'high']).default('medium'),
    AI_MAX_OUTPUT_TOKENS: int(48000, 4000, 128000),
    AI_TIMEOUT_MS: int(300000, 10000, 900000),
    AI_REFUSAL_FALLBACK: bool(true),
    AI_RATE_LIMIT_PER_HOUR: int(20, 1, 1000),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production') {
      if (!env.COOKIE_SECURE) ctx.addIssue({ code: 'custom', path: ['COOKIE_SECURE'], message: 'must be true in production' });
      if (env.CORS_ORIGINS.includes('*')) ctx.addIssue({ code: 'custom', path: ['CORS_ORIGINS'], message: '"*" is not allowed' });
      if (env.EMAIL_TRANSPORT === 'log') ctx.addIssue({ code: 'custom', path: ['EMAIL_TRANSPORT'], message: '"log" is development-only; configure smtp' });
    }
    if (env.EMAIL_TRANSPORT === 'smtp' && !env.SMTP_HOST) ctx.addIssue({ code: 'custom', path: ['SMTP_HOST'], message: 'required when EMAIL_TRANSPORT=smtp' });
  });

/** Parses an env object; throws an Error listing every problem. */
export function parseEnv(source = process.env) {
  const result = schema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return Object.freeze(result.data);
}

let cached;
/** Lazily parsed, frozen configuration. */
export function getConfig() {
  cached ??= parseEnv();
  return cached;
}

/** Test helper: override configuration. */
export function setConfig(config) {
  cached = Object.freeze(config);
}
