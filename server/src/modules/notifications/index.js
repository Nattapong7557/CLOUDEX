import { Router } from 'express';

import { errorResponse } from '../../docs/schemas.js';
import { z } from '../../docs/zod.js';
import { validate } from '../../middlewares/validate.js';
import { NotificationType } from '../settings/settings.repository.js';
import { NotificationsRepository } from './notifications.repository.js';
import { NotificationsService } from './notifications.service.js';

const ListQuerySchema = z
  .object({ limit: z.coerce.number().int().min(1).max(50).default(20) })
  .strict();
const IdParamsSchema = z.object({ id: z.uuid() });

const NotificationSchema = z
  .object({
    id: z.uuid(),
    type: z.enum(Object.values(NotificationType)),
    title: z.string(),
    body: z.string(),
    link: z.string().nullable().openapi({ description: 'In-app path to open, e.g. /drives' }),
    read: z.boolean(),
    createdAt: z.iso.datetime(),
  })
  .openapi('Notification');

const ListResponseSchema = z.object({
  data: z.object({ items: z.array(NotificationSchema), unreadCount: z.number().int() }),
});

/** @param {import('./notifications.repository.js').Notification} n */
const toPublic = (n) => ({
  id: n.id,
  type: n.type,
  title: n.title,
  body: n.body,
  link: typeof n.data?.link === 'string' && n.data.link.startsWith('/') ? n.data.link : null,
  read: n.readAt !== null,
  createdAt: n.createdAt.toISOString(),
});

/**
 * Small module, so routes/controller/docs live together in one file.
 *
 * @param {object} deps
 * @param {import('../../db/database.js').Database} deps.database
 * @param {import('../settings/settings.repository.js').SettingsRepository} deps.settingsRepository
 * @param {import('pino').Logger} deps.logger
 * @param {import('express').RequestHandler} deps.authenticate
 */
export function createNotificationsModule({ database, settingsRepository, logger, authenticate }) {
  const notificationsService = new NotificationsService({
    notificationsRepository: new NotificationsRepository({ database }),
    settingsRepository,
    logger,
  });

  const router = Router();
  router.use(authenticate);

  router.get('/', validate({ query: ListQuerySchema }), async (req, res) => {
    const { items, unreadCount } = await notificationsService.listForUser(
      req.user.id,
      req.valid.query.limit,
    );
    res.json({ data: { items: items.map(toPublic), unreadCount } });
  });

  router.post('/read-all', async (req, res) => {
    await notificationsService.markAllRead(req.user.id);
    res.status(204).end();
  });

  router.post('/:id/read', validate({ params: IdParamsSchema }), async (req, res) => {
    await notificationsService.markRead(req.user.id, req.valid.params.id);
    res.status(204).end();
  });

  const registerDocs = (registry) => {
    const sec = [{ cookieAuth: [] }];
    registry.registerPath({
      method: 'get',
      path: '/notifications',
      tags: ['Notifications'],
      summary: 'Latest notifications and the unread count',
      security: sec,
      request: { query: ListQuerySchema },
      responses: {
        200: {
          description: 'Notifications',
          content: { 'application/json': { schema: ListResponseSchema } },
        },
        401: errorResponse('Not logged in'),
      },
    });
    registry.registerPath({
      method: 'post',
      path: '/notifications/{id}/read',
      tags: ['Notifications'],
      summary: 'Mark one notification as read',
      security: sec,
      request: { params: IdParamsSchema },
      responses: { 204: { description: 'Marked' }, 404: errorResponse('Not found') },
    });
    registry.registerPath({
      method: 'post',
      path: '/notifications/read-all',
      tags: ['Notifications'],
      summary: 'Mark all notifications as read',
      security: sec,
      responses: { 204: { description: 'Marked' } },
    });
  };

  return { module: { path: '/notifications', router, registerDocs }, notificationsService };
}
