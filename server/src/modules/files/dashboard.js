import { Router } from 'express';

import { errorResponse } from '../../docs/schemas.js';
import { z } from '../../docs/zod.js';
import { FileCategory } from './fileCategories.js';
import { PublicFileSchema } from './files.schemas.js';
import { toPublicFile } from './files.presenter.js';

const SummarySchema = z.object({
  data: z.object({
    totals: z.object({
      files: z.number().int(),
      folders: z.number().int(),
      trashed: z.number().int(),
      accounts: z.number().int(),
      accountsNeedingAttention: z.number().int(),
      storedBytes: z.number(),
      lastSyncedAt: z.iso.datetime().nullable(),
    }),
    // partialRecord: only categories the user actually has appear.
    byCategory: z.partialRecord(
      z.enum(Object.values(FileCategory)),
      z.object({ count: z.number().int(), bytes: z.number() }),
    ),
    recentFiles: z.array(PublicFileSchema),
  }),
});

/**
 * @param {{ filesService: import('./files.service.js').FilesService, authenticate: import('express').RequestHandler }} deps
 */
export function createDashboardRouter({ filesService, authenticate }) {
  const router = Router();
  router.get('/summary', authenticate, async (req, res) => {
    const summary = await filesService.summary(req.user.id);
    res.json({
      data: {
        ...summary,
        totals: {
          ...summary.totals,
          lastSyncedAt: summary.totals.lastSyncedAt?.toISOString() ?? null,
        },
        recentFiles: summary.recentFiles.map(toPublicFile),
      },
    });
  });
  return router;
}

/** @param {import('@asteasolutions/zod-to-openapi').OpenAPIRegistry} registry */
export function registerDashboardDocs(registry) {
  registry.registerPath({
    method: 'get',
    path: '/dashboard/summary',
    tags: ['Dashboard'],
    summary: 'Totals, files per category and the most recently modified files — one request',
    security: [{ cookieAuth: [] }],
    responses: {
      200: { description: 'Summary', content: { 'application/json': { schema: SummarySchema } } },
      401: errorResponse('Not logged in'),
    },
  });
}
