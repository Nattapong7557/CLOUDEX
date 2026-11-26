import pino from 'pino';

import { createApp } from '../../../src/app.js';
import { loadConfig } from '../../../src/config/env.js';
import { buildContainer } from '../../../src/container.js';
import { TEST_ENV } from '../../support/testEnv.js';

export { TEST_ENV };

/** In-memory stand-in for the real Database. */
export function createFakeDatabase({ reachable = true } = {}) {
  return {
    async ping() {
      if (!reachable) throw new Error('connection refused');
    },
    async query() {
      throw new Error('query() not stubbed for this test');
    },
    async close() {},
  };
}

/**
 * Builds the real app wired with fakes — the same composition as production,
 * only the outer dependencies are swapped (that's what Dependency Injection buys us).
 */
export function buildTestApp({ env = {}, database = createFakeDatabase() } = {}) {
  const config = loadConfig({ ...TEST_ENV, ...env });
  const container = buildContainer(config, { logger: pino({ level: 'silent' }), database });
  return createApp(container);
}
