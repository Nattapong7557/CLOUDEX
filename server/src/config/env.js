import path from 'node:path';

import { z } from 'zod';

/**
 * Parses a "true"/"false" environment string into a real boolean.
 * Environment variables are always strings, so `Boolean("false")` would be `true` — a classic bug.
 */
const booleanFromString = (defaultValue) =>
  z
    .enum(['true', 'false'])
    .default(defaultValue)
    .transform((value) => value === 'true');

const MAX_PROXY_HOPS = 10;

/**
 * How many reverse proxies sit in front of the app, as Express's `trust proxy` setting.
 *
 * - "false" / "0" → trust no proxy: `req.ip` is the TCP peer (local development).
 * - "1", "2", … → trust exactly that many hops. `req.ip` is read from `X-Forwarded-For` counting
 *   from the right, so a client cannot fake its IP by sending its own header.
 * - "true" → trust EVERY hop. The left-most `X-Forwarded-For` entry wins, and the client writes that
 *   entry, so anyone could pick a new IP per request and dodge the per-IP rate limits. Allowed only
 *   outside production (see `productionIssues`).
 */
const trustProxyFromString = z
  .string()
  .trim()
  .default('false')
  .refine(
    (value) =>
      value === 'true' ||
      value === 'false' ||
      (/^\d+$/.test(value) && Number(value) <= MAX_PROXY_HOPS),
    { message: `must be "false", "true" or a proxy hop count from 0 to ${MAX_PROXY_HOPS}` },
  )
  .transform((value) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    const hops = Number(value);
    return hops === 0 ? false : hops;
  });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  APP_ORIGIN: z.url(),
  TRUST_PROXY: trustProxyFromString,
  API_DOCS_ENABLED: booleanFromString('true'),
  DATABASE_URL: z.url(),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET must be at least 32 characters (use a random value)'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  COOKIE_SECURE: booleanFromString('true'),
  BCRYPT_COST: z.coerce.number().int().min(4).max(15).default(12),
  RATE_LIMIT_ENABLED: booleanFromString('true'),
  GOOGLE_CLIENT_ID: z
    .string()
    .regex(
      /\.apps\.googleusercontent\.com$/,
      'GOOGLE_CLIENT_ID must be an OAuth client ID from Google Cloud (Step 0)',
    ),
  GOOGLE_CLIENT_SECRET: z.string().min(1, 'GOOGLE_CLIENT_SECRET is required (Step 0)'),
  GOOGLE_REDIRECT_URI: z.url(),
  TOKEN_ENCRYPTION_KEY: z.string().refine((value) => Buffer.from(value, 'base64').length === 32, {
    message: 'TOKEN_ENCRYPTION_KEY must be 32 random bytes encoded as base64',
  }),
  SYNC_SCHEDULER_ENABLED: booleanFromString('true'),
  SYNC_SCHEDULER_INTERVAL_SECONDS: z.coerce.number().int().min(10).max(3600).default(60),
  UPLOAD_MAX_MB: z.coerce.number().int().min(1).max(5120).default(100),
  MAINTENANCE_ENABLED: booleanFromString('true'),
  SERVE_CLIENT: booleanFromString('false'),
  CLIENT_DIST_DIR: z.string().min(1).default('../client/dist'),
});

/**
 * Rules that only apply to production: settings that are acceptable on a developer laptop but
 * dangerous on a real server. Checked after parsing so the error names the exact variable.
 */
const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

function productionIssues(env) {
  if (env.NODE_ENV !== 'production') return [];
  const issues = [];
  if (!env.COOKIE_SECURE) {
    issues.push({
      path: ['COOKIE_SECURE'],
      message: 'must be true in production (cookies over HTTPS only)',
    });
  }
  const origin = new URL(env.APP_ORIGIN);
  // Compare the parsed hostname, not a string prefix: "http://localhost.evil.example" is not local.
  if (origin.protocol !== 'https:' && !LOCAL_HOSTNAMES.has(origin.hostname)) {
    issues.push({ path: ['APP_ORIGIN'], message: 'must use https:// in production' });
  }
  if (!env.RATE_LIMIT_ENABLED) {
    issues.push({ path: ['RATE_LIMIT_ENABLED'], message: 'must be true in production' });
  }
  if (env.TRUST_PROXY === true) {
    issues.push({
      path: ['TRUST_PROXY'],
      message:
        'must be a proxy hop count (e.g. 1) in production — "true" lets clients fake their IP and bypass rate limits',
    });
  }
  return issues;
}

export class ConfigError extends Error {
  constructor(issues) {
    const lines = issues.map(
      (issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    super(`Invalid environment configuration:\n${lines.join('\n')}`);
    this.name = 'ConfigError';
    this.issues = issues;
  }
}

/**
 * Validates raw environment variables and maps them into a structured, immutable config object.
 * Fail-fast: the app refuses to start with a broken config instead of failing later at runtime.
 *
 * @param {Record<string, string | undefined>} [rawEnv=process.env]
 * @returns {Readonly<AppConfig>}
 */
export function loadConfig(rawEnv = process.env) {
  const result = envSchema.safeParse(rawEnv);
  if (!result.success) {
    throw new ConfigError(result.error.issues);
  }

  const env = result.data;
  const isProduction = env.NODE_ENV === 'production';
  const unsafe = productionIssues(env);
  if (unsafe.length > 0) throw new ConfigError(unsafe);

  return deepFreeze({
    env: env.NODE_ENV,
    isProduction,
    server: {
      port: env.PORT,
      trustProxy: env.TRUST_PROXY,
    },
    app: {
      origin: new URL(env.APP_ORIGIN).origin,
    },
    log: {
      level: env.LOG_LEVEL,
      pretty: env.NODE_ENV === 'development',
    },
    database: {
      url: env.DATABASE_URL,
      poolMax: env.DATABASE_POOL_MAX,
    },
    docs: {
      enabled: env.API_DOCS_ENABLED,
    },
    auth: {
      accessTokenSecret: env.JWT_ACCESS_SECRET,
      accessTokenTtlSeconds: env.ACCESS_TOKEN_TTL_SECONDS,
      refreshTokenTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
      cookieSecure: env.COOKIE_SECURE,
      bcryptCost: env.BCRYPT_COST,
    },
    rateLimit: {
      enabled: env.RATE_LIMIT_ENABLED,
    },
    google: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      redirectUri: env.GOOGLE_REDIRECT_URI,
    },
    encryption: {
      tokenKey: Buffer.from(env.TOKEN_ENCRYPTION_KEY, 'base64'),
    },
    sync: {
      schedulerEnabled: env.SYNC_SCHEDULER_ENABLED,
      schedulerIntervalSeconds: env.SYNC_SCHEDULER_INTERVAL_SECONDS,
    },
    files: {
      maxUploadBytes: env.UPLOAD_MAX_MB * 1024 * 1024,
    },
    maintenance: {
      enabled: env.MAINTENANCE_ENABLED,
    },
    client: {
      serve: env.SERVE_CLIENT,
      // Resolved against the server's working directory (the server/ folder for npm scripts).
      distDir: path.resolve(env.CLIENT_DIST_DIR),
    },
  });
}

const databaseEnvSchema = envSchema.pick({ DATABASE_URL: true, DATABASE_POOL_MAX: true });

/**
 * Only the database settings — for CLI tools such as `db:setup` that must work before the rest of
 * the configuration (e.g. Google credentials) has been filled in.
 *
 * @param {Record<string, string | undefined>} [rawEnv=process.env]
 * @returns {Readonly<{ url: string, poolMax: number }>}
 */
export function loadDatabaseConfig(rawEnv = process.env) {
  const result = databaseEnvSchema.safeParse(rawEnv);
  if (!result.success) throw new ConfigError(result.error.issues);
  return Object.freeze({ url: result.data.DATABASE_URL, poolMax: result.data.DATABASE_POOL_MAX });
}

function deepFreeze(object) {
  for (const value of Object.values(object)) {
    // Typed arrays (e.g. the Buffer holding the encryption key) cannot be frozen.
    if (value && typeof value === 'object' && !ArrayBuffer.isView(value)) deepFreeze(value);
  }
  return Object.freeze(object);
}

/**
 * @typedef {object} AppConfig
 * @property {'development'|'test'|'production'} env
 * @property {boolean} isProduction
 * @property {{ port: number, trustProxy: boolean | number }} server
 * @property {{ origin: string }} app
 * @property {{ level: string, pretty: boolean }} log
 * @property {{ url: string, poolMax: number }} database
 * @property {{ enabled: boolean }} docs
 * @property {{ accessTokenSecret: string, accessTokenTtlSeconds: number, refreshTokenTtlDays: number, cookieSecure: boolean, bcryptCost: number }} auth
 * @property {{ enabled: boolean }} rateLimit
 * @property {{ clientId: string, clientSecret: string, redirectUri: string }} google
 * @property {{ tokenKey: Buffer }} encryption
 * @property {{ schedulerEnabled: boolean, schedulerIntervalSeconds: number }} sync
 * @property {{ maxUploadBytes: number }} files
 * @property {{ enabled: boolean }} maintenance
 * @property {{ serve: boolean, distDir: string }} client
 */
