import pino from 'pino';

import { createApp } from '../../../src/app.js';
import { loadConfig } from '../../../src/config/env.js';
import { buildContainer } from '../../../src/container.js';
import { FakeGoogleDriveApi, FakeGoogleOAuthClient } from '../../support/fakeGoogle.js';
import { TEST_ENV } from '../../support/testEnv.js';

/**
 * The real application wired to the real test database. Only the logger is silenced and Google is
 * replaced by in-memory fakes, so tests never touch the internet.
 *
 * Returns the container too, so tests can reach services and wait for background work
 * (`container.backgroundTasks.drain()`).
 *
 * @param {import('../../../src/db/database.js').Database} database
 * @param {Record<string, string>} [env]  Overrides for TEST_ENV.
 * @param {object} [overrides]  Container overrides (e.g. a pre-configured FakeGoogleOAuthClient).
 */
export function buildIntegrationContext(database, env = {}, overrides = {}) {
  const config = loadConfig({ ...TEST_ENV, ...env });
  const container = buildContainer(config, {
    logger: pino({ level: 'silent' }),
    database,
    googleOAuthClient: new FakeGoogleOAuthClient(),
    googleDriveApi: new FakeGoogleDriveApi(),
    ...overrides,
  });
  return { app: createApp(container), container };
}

/** Shorthand when a test only needs the HTTP app. */
export function buildIntegrationApp(database, env = {}, overrides = {}) {
  return buildIntegrationContext(database, env, overrides).app;
}
