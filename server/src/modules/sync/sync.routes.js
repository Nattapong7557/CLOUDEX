import { Router } from 'express';

import { createRateLimiter } from '../../middlewares/rateLimiter.js';
import { validate } from '../../middlewares/validate.js';
import { z } from '../../docs/zod.js';

export const AccountIdParamsSchema = z.object({ id: z.uuid() });

/**
 * @param {object} deps
 * @param {import('./sync.controller.js').SyncController} deps.controller
 * @param {import('express').RequestHandler} deps.authenticate
 * @param {boolean} deps.rateLimitEnabled
 */
export function createSyncRouter({ controller, authenticate, rateLimitEnabled }) {
  const router = Router();
  // Manual sync costs Google API quota — a stuck "Sync" button must not hammer Google.
  const manualSyncLimiter = createRateLimiter({
    enabled: rateLimitEnabled,
    windowMs: 60 * 1000,
    limit: 10,
  });

  router.use(authenticate);
  router.post('/', manualSyncLimiter, controller.syncAll);
  router.post(
    '/accounts/:id',
    manualSyncLimiter,
    validate({ params: AccountIdParamsSchema }),
    controller.syncOne,
  );
  router.get('/status', controller.status);
  return router;
}
