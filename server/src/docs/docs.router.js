import { Router } from 'express';
import swaggerUi from 'swagger-ui-express';

/**
 * Serves the interactive Swagger UI at `/` and the raw spec at `/openapi.json`.
 * @param {object} openApiDocument
 */
export function createDocsRouter(openApiDocument) {
  const router = Router();

  router.get('/openapi.json', (_req, res) => res.json(openApiDocument));
  router.use(
    '/',
    swaggerUi.serve,
    swaggerUi.setup(openApiDocument, {
      customSiteTitle: 'CLOUDEX API Docs',
      swaggerOptions: { withCredentials: true },
    }),
  );

  return router;
}
