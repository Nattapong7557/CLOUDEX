import { Router } from 'express';

import { NotFoundError } from '../../core/errors.js';
import { errorResponse } from '../../docs/schemas.js';
import { z } from '../../docs/zod.js';
import { validate } from '../../middlewares/validate.js';
import { AuditAction } from '../activity/activityLogger.js';
import { NotificationType } from '../settings/settings.repository.js';
import { PublicUserSchema, toPublicUser } from '../users/users.presenter.js';

/** Choices offered in the UI. 0 = auto-sync off. Fixed steps keep Google API usage predictable. */
export const AUTO_SYNC_CHOICES = Object.freeze([0, 5, 15, 30, 60, 180, 360, 720, 1440]);

const SettingsSchema = z
  .object({
    autoSyncIntervalMinutes: z
      .number()
      .int()
      .refine((value) => AUTO_SYNC_CHOICES.includes(value), {
        message: `Must be one of ${AUTO_SYNC_CHOICES.join(', ')}`,
      })
      .openapi({ description: 'Minutes between automatic syncs; 0 = off' }),
    notificationPrefs: z
      .object(Object.fromEntries(Object.values(NotificationType).map((t) => [t, z.boolean()])))
      .partial()
      .strict(),
  })
  .openapi('UserSettings');

const UpdateSettingsSchema = SettingsSchema.partial().strict();
const UpdateProfileSchema = z
  .object({ displayName: z.string().trim().min(1).max(100) })
  .strict()
  .openapi('UpdateProfileRequest');

/**
 * "Me" — the logged-in user's own profile and preferences. There is no user id in these URLs:
 * the user always comes from the session, so nobody can address someone else's settings.
 *
 * @param {object} deps
 * @param {import('../settings/settings.repository.js').SettingsRepository} deps.settingsRepository
 * @param {import('../users/users.repository.js').UsersRepository} deps.usersRepository
 * @param {import('../activity/activityLogger.js').ActivityLogger} deps.activityLogger
 * @param {import('express').RequestHandler} deps.authenticate
 */
export function createMeModule({
  settingsRepository,
  usersRepository,
  activityLogger,
  authenticate,
}) {
  const router = Router();
  router.use(authenticate);

  router.get('/settings', async (req, res) => {
    res.json({ data: { settings: await settingsRepository.get(req.user.id) } });
  });

  router.patch('/settings', validate({ body: UpdateSettingsSchema }), async (req, res) => {
    const settings = await settingsRepository.update(req.user.id, req.valid.body);
    activityLogger.record(req, AuditAction.SETTINGS_UPDATED, {
      metadata: { changed: Object.keys(req.valid.body).join(',') },
    });
    res.json({ data: { settings } });
  });

  router.patch('/profile', validate({ body: UpdateProfileSchema }), async (req, res) => {
    const user = await usersRepository.updateDisplayName(req.user.id, req.valid.body.displayName);
    if (!user) throw new NotFoundError('User not found');
    activityLogger.record(req, AuditAction.PROFILE_UPDATED, {
      targetType: 'user',
      targetId: user.id,
    });
    res.json({ data: { user: toPublicUser(user) } });
  });

  const registerDocs = (registry) => {
    const sec = [{ cookieAuth: [] }];
    const settingsResponse = {
      description: 'Settings',
      content: {
        'application/json': { schema: z.object({ data: z.object({ settings: SettingsSchema }) }) },
      },
    };
    registry.registerPath({
      method: 'get',
      path: '/me/settings',
      tags: ['Me'],
      summary: 'My preferences (defaults until changed)',
      security: sec,
      responses: { 200: settingsResponse, 401: errorResponse('Not logged in') },
    });
    registry.registerPath({
      method: 'patch',
      path: '/me/settings',
      tags: ['Me'],
      summary: 'Change preferences — only the fields sent; notification switches are merged',
      security: sec,
      request: { body: { content: { 'application/json': { schema: UpdateSettingsSchema } } } },
      responses: { 200: settingsResponse, 400: errorResponse('Invalid value') },
    });
    registry.registerPath({
      method: 'patch',
      path: '/me/profile',
      tags: ['Me'],
      summary: 'Change my display name',
      security: sec,
      request: { body: { content: { 'application/json': { schema: UpdateProfileSchema } } } },
      responses: {
        200: {
          description: 'Updated user',
          content: {
            'application/json': {
              schema: z.object({ data: z.object({ user: PublicUserSchema }) }),
            },
          },
        },
        400: errorResponse('Invalid name'),
      },
    });
  };

  return { module: { path: '/me', router, registerDocs } };
}
