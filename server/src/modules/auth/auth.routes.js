import { Router } from 'express';

import { createRateLimiter } from '../../middlewares/rateLimiter.js';
import { validate } from '../../middlewares/validate.js';
import { ChangePasswordBodySchema, LoginBodySchema, RegisterBodySchema } from './auth.schemas.js';

const MINUTE = 60 * 1000;

/**
 * @param {object} deps
 * @param {import('./auth.controller.js').AuthController} deps.authController
 * @param {import('express').RequestHandler} deps.authenticate
 * @param {boolean} deps.rateLimitEnabled
 */
export function createAuthRouter({ authController, authenticate, rateLimitEnabled }) {
  const router = Router();

  // Auth responses carry personal data and Set-Cookie headers — never let a proxy or the browser cache them.
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const loginLimiter = createRateLimiter({
    enabled: rateLimitEnabled,
    windowMs: 15 * MINUTE,
    limit: 10,
  });
  const registerLimiter = createRateLimiter({
    enabled: rateLimitEnabled,
    windowMs: 60 * MINUTE,
    limit: 10,
  });
  const refreshLimiter = createRateLimiter({
    enabled: rateLimitEnabled,
    windowMs: 15 * MINUTE,
    limit: 60,
  });
  // Second line of defence: attempts against ONE account, whatever IP they come from
  // (distributed password guessing). Keyed by the normalised email after validation.
  const perAccountLoginLimiter = createRateLimiter({
    enabled: rateLimitEnabled,
    windowMs: 15 * MINUTE,
    limit: 8,
    keyGenerator: (req) => `login:${req.valid.body.email}`,
  });

  router.post(
    '/register',
    registerLimiter,
    validate({ body: RegisterBodySchema }),
    authController.register,
  );
  router.post(
    '/login',
    loginLimiter,
    validate({ body: LoginBodySchema }),
    perAccountLoginLimiter,
    authController.login,
  );
  router.post('/refresh', refreshLimiter, authController.refresh);
  router.post('/logout', authController.logout);
  router.get('/me', authenticate, authController.me);
  router.post(
    '/password',
    authenticate,
    loginLimiter, // guessing the current password here is as sensitive as guessing it at login
    validate({ body: ChangePasswordBodySchema }),
    authController.changePassword,
  );

  return router;
}
