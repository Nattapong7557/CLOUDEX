import { Router } from 'express';

import { errorResponse } from '../../docs/schemas.js';
import { z } from '../../docs/zod.js';
import { authorize } from '../../middlewares/authenticate.js';
import { validate } from '../../middlewares/validate.js';
import { RefreshTokensRepository } from '../auth/refreshTokens.repository.js';
import { AdminController } from './admin.controller.js';
import { AdminRepository } from './admin.repository.js';
import {
  ActivityEntrySchema,
  AdminDriveAccountSchema,
  AdminUserSchema,
  ListActivityQuerySchema,
  ListUsersQuerySchema,
  UpdateUserBodySchema,
  UserIdParamsSchema,
} from './admin.schemas.js';
import { AdminService } from './admin.service.js';

/**
 * Admin area: /api/v1/admin/*. EVERY route requires a logged-in user with the admin role —
 * declared once with `router.use`, so a newly added route can never forget the check.
 *
 * @param {object} deps
 * @param {import('../../db/database.js').Database} deps.database
 * @param {import('pino').Logger} deps.logger
 * @param {import('../google-accounts/googleAccounts.repository.js').GoogleAccountsRepository} deps.googleAccountsRepository
 * @param {import('../google-accounts/googleAccountAuth.js').GoogleAccountAuth} deps.googleAccountAuth
 * @param {import('../../integrations/google/googleOAuthClient.js').GoogleOAuthClient} deps.googleOAuthClient
 * @param {import('../activity/activityLogger.js').ActivityLogger} deps.activityLogger
 * @param {import('express').RequestHandler} deps.authenticate
 */
export function createAdminModule({
  database,
  logger,
  googleAccountsRepository,
  googleAccountAuth,
  googleOAuthClient,
  activityLogger,
  authenticate,
}) {
  const adminService = new AdminService({
    database,
    adminRepository: new AdminRepository({ database }),
    refreshTokensRepository: new RefreshTokensRepository({ database }),
    googleAccountsRepository,
    googleAccountAuth,
    googleOAuthClient,
    logger,
  });
  const controller = new AdminController({ adminService, activityLogger });

  const router = Router();
  router.use(authenticate, authorize('admin'));
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  const withId = validate({ params: UserIdParamsSchema });
  router.get('/stats', controller.stats);
  router.get('/users', validate({ query: ListUsersQuerySchema }), controller.listUsers);
  router.get('/users/:id', withId, controller.getUser);
  router.patch(
    '/users/:id',
    withId,
    validate({ body: UpdateUserBodySchema }),
    controller.updateUser,
  );
  router.delete('/users/:id', withId, controller.deleteUser);
  router.get('/activity', validate({ query: ListActivityQuerySchema }), controller.listActivity);

  return { module: { path: '/admin', router, registerDocs: registerAdminDocs } };
}

function registerAdminDocs(registry) {
  const sec = [{ cookieAuth: [] }];
  const json = (description, schema) => ({
    description,
    content: { 'application/json': { schema } },
  });
  const denied = {
    401: errorResponse('Not logged in'),
    403: errorResponse('Not an admin'),
  };
  const userDetail = z.object({
    data: z.object({ user: AdminUserSchema, driveAccounts: z.array(AdminDriveAccountSchema) }),
  });

  registry.registerPath({
    method: 'get',
    path: '/admin/stats',
    tags: ['Admin'],
    summary: 'System-wide numbers (counts only)',
    security: sec,
    responses: { 200: { description: 'Stats' }, ...denied },
  });
  registry.registerPath({
    method: 'get',
    path: '/admin/users',
    tags: ['Admin'],
    summary: 'List / search users',
    security: sec,
    request: { query: ListUsersQuerySchema },
    responses: {
      200: json(
        'Users',
        z.object({
          data: z.object({ items: z.array(AdminUserSchema), nextCursor: z.string().nullable() }),
        }),
      ),
      ...denied,
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/admin/users/{id}',
    tags: ['Admin'],
    summary: 'A user and the Google addresses they linked — never their files',
    security: sec,
    request: { params: UserIdParamsSchema },
    responses: { 200: json('User', userDetail), 404: errorResponse('Not found'), ...denied },
  });
  registry.registerPath({
    method: 'patch',
    path: '/admin/users/{id}',
    tags: ['Admin'],
    summary: 'Suspend / reactivate, promote / demote',
    description:
      'Suspending ends all sessions immediately. Cannot target yourself; the last active admin cannot be removed.',
    security: sec,
    request: {
      params: UserIdParamsSchema,
      body: { content: { 'application/json': { schema: UpdateUserBodySchema } } },
    },
    responses: {
      200: json('Updated', userDetail),
      400: errorResponse('CANNOT_MODIFY_SELF or invalid body'),
      404: errorResponse('Not found'),
      409: errorResponse('LAST_ADMIN'),
      ...denied,
    },
  });
  registry.registerPath({
    method: 'delete',
    path: '/admin/users/{id}',
    tags: ['Admin'],
    summary: 'Delete a user (revokes their Google grants first)',
    security: sec,
    request: { params: UserIdParamsSchema },
    responses: {
      204: { description: 'Deleted' },
      400: errorResponse('CANNOT_MODIFY_SELF'),
      404: errorResponse('Not found'),
      409: errorResponse('LAST_ADMIN'),
      ...denied,
    },
  });
  registry.registerPath({
    method: 'get',
    path: '/admin/activity',
    tags: ['Admin'],
    summary: 'Audit trail (newest first). Metadata never contains file names.',
    security: sec,
    request: { query: ListActivityQuerySchema },
    responses: {
      200: json(
        'Activity',
        z.object({
          data: z.object({
            items: z.array(ActivityEntrySchema),
            nextCursor: z.string().nullable(),
          }),
        }),
      ),
      ...denied,
    },
  });
}
