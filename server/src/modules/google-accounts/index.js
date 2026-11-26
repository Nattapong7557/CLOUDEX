import { GoogleAccountAuth } from './googleAccountAuth.js';
import { GoogleAccountsController } from './googleAccounts.controller.js';
import { registerGoogleAccountsDocs } from './googleAccounts.docs.js';
import { GoogleAccountsRepository } from './googleAccounts.repository.js';
import { createGoogleAccountsRouter } from './googleAccounts.routes.js';
import { GoogleAccountsService } from './googleAccounts.service.js';
import { OAuthStatesRepository } from './oauthStates.repository.js';

/**
 * @param {object} deps
 * @param {import('../../config/env.js').AppConfig} deps.config
 * @param {import('../../db/database.js').Database} deps.database
 * @param {import('pino').Logger} deps.logger
 * @param {import('../../security/tokenCipher.js').TokenCipher} deps.tokenCipher
 * @param {import('../../integrations/google/googleOAuthClient.js').GoogleOAuthClient} deps.googleOAuthClient
 * @param {import('../../integrations/google/googleDriveApi.js').GoogleDriveApi} deps.googleDriveApi
 * @param {import('express').RequestHandler} deps.authenticate
 * @param {(account: import('./googleAccounts.repository.js').GoogleAccount) => Promise<void>} [deps.onAccountConnected]
 * @param {(account: import('./googleAccounts.repository.js').GoogleAccount) => Promise<void>} [deps.onReauthRequired]
 * @param {import('../activity/activityLogger.js').ActivityLogger} deps.activityLogger
 */
export function createGoogleAccountsModule({
  config,
  database,
  logger,
  tokenCipher,
  googleOAuthClient,
  googleDriveApi,
  authenticate,
  onAccountConnected,
  onReauthRequired,
  activityLogger,
}) {
  const googleAccountsRepository = new GoogleAccountsRepository({ database });
  const googleAccountAuth = new GoogleAccountAuth({
    tokenCipher,
    googleOAuthClient,
    googleAccountsRepository,
    logger,
    onReauthRequired,
  });
  const googleAccountsService = new GoogleAccountsService({
    googleAccountsRepository,
    oauthStatesRepository: new OAuthStatesRepository({ database }),
    googleOAuthClient,
    googleDriveApi,
    googleAccountAuth,
    tokenCipher,
    logger,
    onAccountConnected,
  });
  const controller = new GoogleAccountsController({
    googleAccountsService,
    appOrigin: config.app.origin,
    cookieSecure: config.auth.cookieSecure,
    activityLogger,
  });

  return {
    module: {
      path: '/google-accounts',
      router: createGoogleAccountsRouter({
        controller,
        authenticate,
        rateLimitEnabled: config.rateLimit.enabled,
      }),
      registerDocs: registerGoogleAccountsDocs,
    },
    // Exposed for later modules (sync, files) that need to call Drive on an account's behalf.
    googleAccountsRepository,
    googleAccountAuth,
  };
}
