/**
 * Two test projects:
 *  - unit         → fast, in-memory, no external services (fakes are injected)
 *  - integration  → runs against a real PostgreSQL test database (`npm run db:up` first)
 *
 * Run one with `npm run test:unit` / `npm run test:integration`, or both with `npm test`.
 */
const base = {
  testEnvironment: 'node',
  transform: {}, // native ES modules — no Babel
  clearMocks: true,
  restoreMocks: true,
};

/** @type {import('jest').Config} */
export default {
  // Integration tests share one database and reset it between tests, so files must not run in
  // parallel. The unit suite is small enough that running serially costs nothing noticeable.
  maxWorkers: 1,
  projects: [
    {
      ...base,
      displayName: 'unit',
      testMatch: ['<rootDir>/tests/unit/**/*.test.js'],
    },
    {
      ...base,
      displayName: 'integration',
      testMatch: ['<rootDir>/tests/integration/**/*.test.js'],
      globalSetup: '<rootDir>/tests/integration/support/globalSetup.js',
    },
  ],
};
