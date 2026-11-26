/**
 * Environment shared by every test. Values are deliberately fake and test-only.
 *  - COOKIE_SECURE=false: Supertest talks plain HTTP and its cookie jar drops Secure cookies.
 *  - BCRYPT_COST=4: the minimum, so hashing does not dominate test time.
 *  - RATE_LIMIT_ENABLED=false: individual tests switch it on when they test it.
 */
export const TEST_ENV = Object.freeze({
  NODE_ENV: 'test',
  APP_ORIGIN: 'http://localhost:5173',
  DATABASE_URL: 'postgres://user:pass@localhost:5432/cloudex_test',
  LOG_LEVEL: 'silent',
  JWT_ACCESS_SECRET: 'test-only-secret-that-is-at-least-32-characters-long',
  COOKIE_SECURE: 'false',
  BCRYPT_COST: '4',
  RATE_LIMIT_ENABLED: 'false',
  GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:5173/api/v1/google-accounts/oauth/callback',
  TOKEN_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
  SYNC_SCHEDULER_ENABLED: 'false',
  MAINTENANCE_ENABLED: 'false',
});
