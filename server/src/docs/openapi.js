import { OpenAPIRegistry, OpenApiGeneratorV31 } from '@asteasolutions/zod-to-openapi';

import { ErrorResponseSchema } from './schemas.js';

/**
 * Builds the OpenAPI 3.1 document from every module's documentation registrar.
 * Each module documents its own endpoints (`registerDocs(registry)`), so adding a module never
 * requires editing this file (Open/Closed Principle).
 *
 * @param {Array<(registry: OpenAPIRegistry) => void>} registrars
 */
export function buildOpenApiDocument(registrars) {
  const registry = new OpenAPIRegistry();
  registry.register('ErrorResponse', ErrorResponseSchema);

  for (const register of registrars) register(registry);

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: '3.1.0',
    info: {
      title: 'CLOUDEX API',
      version: '1.0.0',
      description:
        'Multi-Account Google Drive Management System — manage files from several Google Drive accounts through one web service.',
    },
    servers: [{ url: '/api/v1' }],
  });
}
