import { AuthController } from './auth.controller.js';
import { registerAuthDocs } from './auth.docs.js';
import { createAuthRouter } from './auth.routes.js';
import { AuthService } from './auth.service.js';
import { AuthCookies } from './authCookies.js';
import { RefreshTokensRepository } from './refreshTokens.repository.js';

/**
 * @param {object} deps
 * @param {import('../../config/env.js').AppConfig} deps.config
 * @param {import('../../db/database.js').Database} deps.database
 * @param {import('../users/users.repository.js').UsersRepository} deps.usersRepository
 * @param {import('../../security/passwordHasher.js').BcryptPasswordHasher} deps.passwordHasher
 * @param {import('../../security/jwtService.js').JwtService} deps.jwtService
 * @param {import('express').RequestHandler} deps.authenticate
 * @param {import('../activity/activityLogger.js').ActivityLogger} deps.activityLogger
 * @returns {import('../../app.js').ApiModule}
 */
export function createAuthModule({
  config,
  database,
  usersRepository,
  passwordHasher,
  jwtService,
  authenticate,
  activityLogger,
}) {
  const authService = new AuthService({
    database,
    usersRepository,
    refreshTokensRepository: new RefreshTokensRepository({ database }),
    passwordHasher,
    jwtService,
    refreshTokenTtlDays: config.auth.refreshTokenTtlDays,
  });
  const authCookies = new AuthCookies({
    secure: config.auth.cookieSecure,
    accessTokenTtlSeconds: config.auth.accessTokenTtlSeconds,
  });
  const authController = new AuthController({ authService, authCookies, activityLogger });

  return {
    path: '/auth',
    router: createAuthRouter({
      authController,
      authenticate,
      rateLimitEnabled: config.rateLimit.enabled,
    }),
    registerDocs: registerAuthDocs,
  };
}
