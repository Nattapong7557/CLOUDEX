import { createDashboardRouter, registerDashboardDocs } from './dashboard.js';
import { DriveUploadStorage } from './driveUploadStorage.js';
import { FileOperationsService } from './fileOperations.service.js';
import { FileQueriesRepository } from './fileQueries.repository.js';
import { FilesController } from './files.controller.js';
import { registerFilesDocs } from './files.docs.js';
import { createFilesRouter } from './files.routes.js';
import { FilesService } from './files.service.js';

/**
 * @param {object} deps
 * @param {import('../../config/env.js').AppConfig} deps.config
 * @param {import('../../db/database.js').Database} deps.database
 * @param {import('./files.repository.js').FilesRepository} deps.filesRepository
 * @param {import('../google-accounts/googleAccounts.repository.js').GoogleAccountsRepository} deps.googleAccountsRepository
 * @param {import('../google-accounts/googleAccountAuth.js').GoogleAccountAuth} deps.googleAccountAuth
 * @param {import('../../integrations/google/googleDriveApi.js').GoogleDriveApi} deps.googleDriveApi
 * @param {(account: object) => Promise<void>} deps.onFolderContentsChanged
 * @param {{ onUploadSucceeded?: Function, onUploadFailed?: Function }} [deps.uploadEvents]
 * @param {import('../activity/activityLogger.js').ActivityLogger} deps.activityLogger
 * @param {import('express').RequestHandler} deps.authenticate
 * @returns {{ module: import('../../app.js').ApiModule, dashboardModule: import('../../app.js').ApiModule }}
 */
export function createFilesModule({
  config,
  database,
  filesRepository,
  googleAccountsRepository,
  googleAccountAuth,
  googleDriveApi,
  onFolderContentsChanged,
  uploadEvents,
  activityLogger,
  authenticate,
}) {
  const fileQueries = new FileQueriesRepository({ database });
  const filesService = new FilesService({ fileQueries, googleAccountsRepository });
  const fileOperations = new FileOperationsService({
    fileQueries,
    filesRepository,
    googleAccountsRepository,
    googleAccountAuth,
    googleDriveApi,
    onFolderContentsChanged,
  });

  return {
    module: {
      path: '/files',
      router: createFilesRouter({
        controller: new FilesController({ filesService, fileOperations, activityLogger }),
        authenticate,
        uploadStorage: new DriveUploadStorage({ fileOperations, events: uploadEvents }),
        maxUploadBytes: config.files.maxUploadBytes,
        rateLimitEnabled: config.rateLimit.enabled,
      }),
      registerDocs: registerFilesDocs,
    },
    dashboardModule: {
      path: '/dashboard',
      router: createDashboardRouter({ filesService, authenticate }),
      registerDocs: registerDashboardDocs,
    },
  };
}
