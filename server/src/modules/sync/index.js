import { SyncController } from './sync.controller.js';
import { registerSyncDocs } from './sync.docs.js';
import { createSyncRouter } from './sync.routes.js';
import { SyncService } from './sync.service.js';
import { SyncRunsRepository } from './syncRuns.repository.js';

/**
 * @param {object} deps
 * @param {import('../../config/env.js').AppConfig} deps.config
 * @param {import('../../db/database.js').Database} deps.database
 * @param {import('pino').Logger} deps.logger
 * @param {import('../google-accounts/googleAccounts.repository.js').GoogleAccountsRepository} deps.googleAccountsRepository
 * @param {import('../google-accounts/googleAccountAuth.js').GoogleAccountAuth} deps.googleAccountAuth
 * @param {import('../../integrations/google/googleDriveApi.js').GoogleDriveApi} deps.googleDriveApi
 * @param {import('../files/files.repository.js').FilesRepository} deps.filesRepository
 * @param {import('../../core/backgroundTasks.js').BackgroundTasks} deps.backgroundTasks
 * @param {import('express').RequestHandler} deps.authenticate
 * @param {import('./sync.service.js').SyncEvents} [deps.events]
 */
export function createSyncModule({
  config,
  database,
  logger,
  googleAccountsRepository,
  googleAccountAuth,
  googleDriveApi,
  filesRepository,
  backgroundTasks,
  authenticate,
  events,
}) {
  const syncRunsRepository = new SyncRunsRepository({ database });
  const syncService = new SyncService({
    database,
    googleAccountsRepository,
    googleAccountAuth,
    googleDriveApi,
    filesRepository,
    syncRunsRepository,
    backgroundTasks,
    logger,
    events,
  });

  return {
    module: {
      path: '/sync',
      router: createSyncRouter({
        controller: new SyncController({ syncService }),
        authenticate,
        rateLimitEnabled: config.rateLimit.enabled,
      }),
      registerDocs: registerSyncDocs,
    },
    syncService,
    syncRunsRepository,
  };
}
