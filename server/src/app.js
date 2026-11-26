import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router } from 'express';
import helmet from 'helmet';

import { ForbiddenError } from './core/errors.js';
import { createDocsRouter } from './docs/docs.router.js';
import { buildOpenApiDocument } from './docs/openapi.js';
import { errorHandler } from './middlewares/errorHandler.js';
import { notFound } from './middlewares/notFound.js';
import { createRequestLogger } from './middlewares/requestLogger.js';
import { createClientRouter } from './middlewares/serveClient.js';

export const API_PREFIX = '/api/v1';
const JSON_BODY_LIMIT = '100kb';

/**
 * Builds the Express application. It does NOT call `listen()` — that is `server.js`'s job —
 * so tests can drive the app in memory with Supertest.
 *
 * The middleware ORDER matters: each request flows top → bottom.
 *
 * @param {object} deps
 * @param {import('./config/env.js').AppConfig} deps.config
 * @param {import('pino').Logger} deps.logger
 * @param {ApiModule[]} deps.modules
 */
export function createApp({ config, logger, modules }) {
  const app = express();

  app.set('trust proxy', config.server.trustProxy);

  // 1. Request ID + access log — first, so everything after it can log with the request ID.
  app.use(createRequestLogger(logger));

  // 2. Security headers (CSP, HSTS, X-Content-Type-Options, removes X-Powered-By …).
  app.use(helmet());

  // 3. CORS — only our own frontend (and the API's own pages, e.g. Swagger UI) may call the API
  //    from a browser with cookies. Any other website gets 403.
  app.use(
    cors((req, callback) => {
      const origin = req.get('origin');
      const ownOrigin = `${req.protocol}://${req.get('host')}`;
      // Non-browser clients (curl, server-to-server) send no Origin header.
      if (!origin || origin === config.app.origin || origin === ownOrigin) {
        return callback(null, { origin: true, credentials: true });
      }
      return callback(new ForbiddenError('Origin not allowed', { code: 'CORS_ORIGIN_DENIED' }));
    }),
  );

  // 4. Body + cookie parsing. The small JSON limit blocks cheap memory-exhaustion attacks.
  app.use(express.json({ limit: JSON_BODY_LIMIT }));
  app.use(cookieParser());

  // 5. Feature modules under the versioned prefix.
  app.use(API_PREFIX, createApiRouter(modules));

  // 6. Interactive API documentation.
  if (config.docs.enabled) {
    const openApiDocument = buildOpenApiDocument(modules.map((module) => module.registerDocs));
    app.use('/api/docs', createDocsRouter(openApiDocument));
  }

  // 7. The built React app (production only) — after the API so it never shadows an API route.
  if (config.client.serve) {
    app.use(createClientRouter({ distDir: config.client.distDir }));
  }

  // 8. Fallbacks — must be last.
  app.use(notFound);
  app.use(errorHandler);

  return app;
}

/** @param {ApiModule[]} modules */
function createApiRouter(modules) {
  const router = Router();
  for (const { path, router: moduleRouter } of modules) {
    router.use(path, moduleRouter);
  }
  return router;
}

/**
 * Contract every feature module exposes to the app.
 * @typedef {object} ApiModule
 * @property {string} path  Mount path below /api/v1, e.g. "/health".
 * @property {import('express').Router} router
 * @property {(registry: import('@asteasolutions/zod-to-openapi').OpenAPIRegistry) => void} registerDocs
 */
