import pino from 'pino';

/**
 * Paths that must never appear in logs. pino replaces their values with "[REDACTED]".
 * Logs are often shipped to other systems and read by more people than the database —
 * secrets in logs are one of the most common real-world leaks.
 */
export const REDACTED_PATHS = Object.freeze([
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.passwordHash',
  '*.currentPassword',
  '*.newPassword',
  '*.accessToken',
  '*.refreshToken',
  '*.idToken',
  '*.token',
  '*.clientSecret',
]);

/**
 * @param {{ level: string, pretty: boolean }} options
 * @returns {import('pino').Logger}
 */
export function createLogger({ level, pretty }) {
  return pino({
    level,
    redact: { paths: [...REDACTED_PATHS], censor: '[REDACTED]' },
    transport: pretty
      ? {
          target: 'pino-pretty',
          options: { colorize: true, translateTime: 'SYS:HH:MM:ss', ignore: 'pid,hostname' },
        }
      : undefined,
  });
}
