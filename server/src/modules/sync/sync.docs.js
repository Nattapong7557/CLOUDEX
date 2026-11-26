import { errorResponse } from '../../docs/schemas.js';
import { z } from '../../docs/zod.js';
import { SyncStatusResponseSchema } from './sync.presenter.js';
import { AccountIdParamsSchema } from './sync.routes.js';

const AcceptedSchema = z.object({
  data: z.object({
    accountIds: z.array(z.uuid()).openapi({
      description: 'Accounts a sync was started for (accounts needing reconnection are skipped)',
    }),
  }),
});

const accepted = {
  description: 'Sync started in the background — follow progress via GET /sync/status',
  content: { 'application/json': { schema: AcceptedSchema } },
};

/** @param {import('@asteasolutions/zod-to-openapi').OpenAPIRegistry} registry */
export function registerSyncDocs(registry) {
  registry.registerPath({
    method: 'post',
    path: '/sync',
    tags: ['Sync'],
    summary: "Sync all of the current user's Google Drive accounts",
    security: [{ cookieAuth: [] }],
    responses: {
      202: accepted,
      401: errorResponse('Not logged in'),
      429: errorResponse('Too many sync requests'),
    },
  });

  registry.registerPath({
    method: 'post',
    path: '/sync/accounts/{id}',
    tags: ['Sync'],
    summary: 'Sync one Google Drive account',
    security: [{ cookieAuth: [] }],
    request: { params: AccountIdParamsSchema },
    responses: {
      202: accepted,
      401: errorResponse('Not logged in'),
      404: errorResponse('No such account for this user'),
      429: errorResponse('Too many sync requests'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/sync/status',
    tags: ['Sync'],
    summary: 'Sync state of every linked account plus recent sync history',
    security: [{ cookieAuth: [] }],
    responses: {
      200: {
        description: 'Sync status',
        content: { 'application/json': { schema: SyncStatusResponseSchema } },
      },
      401: errorResponse('Not logged in'),
    },
  });
}
