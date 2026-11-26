import { Router } from 'express';

import { createRateLimiter } from '../../middlewares/rateLimiter.js';
import { validate } from '../../middlewares/validate.js';
import { AccountIdParamsSchema, ConnectBodySchema } from './googleAccounts.schemas.js';

/**
 * @param {object} deps
 * @param {import('./googleAccounts.controller.js').GoogleAccountsController} deps.controller
 * @param {import('express').RequestHandler} deps.authenticate
 * @param {boolean} deps.rateLimitEnabled
 */
export function createGoogleAccountsRouter({ controller, authenticate, rateLimitEnabled }) {
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // Public on purpose: Google redirects the browser here, and the session cookie (SameSite=Strict)
  // is not sent on that cross-site redirect. The user is identified through the OAuth state.
  router.get(
    '/oauth/callback',
    createRateLimiter({ enabled: rateLimitEnabled, windowMs: 15 * 60 * 1000, limit: 30 }),
    controller.callback,
  );

  router.use(authenticate);
  router.get('/', controller.list);
  router.post(
    '/connect',
    createRateLimiter({ enabled: rateLimitEnabled, windowMs: 15 * 60 * 1000, limit: 20 }),
    validate({ body: ConnectBodySchema }),
    controller.connect,
  );
  router.delete('/:id', validate({ params: AccountIdParamsSchema }), controller.disconnect);

  return router;
}
