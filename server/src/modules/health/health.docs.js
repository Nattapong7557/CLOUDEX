import { dataEnvelope } from '../../docs/schemas.js';
import { z } from '../../docs/zod.js';

const LivenessSchema = z
  .object({
    status: z.literal('ok'),
    uptimeSeconds: z.number().int().openapi({ example: 42 }),
    timestamp: z.iso.datetime(),
  })
  .openapi('Liveness');

const ReadinessSchema = z
  .object({
    status: z.enum(['ok', 'unavailable']),
    checks: z.object({ database: z.enum(['up', 'down']) }),
    timestamp: z.iso.datetime(),
  })
  .openapi('Readiness');

/** @param {import('@asteasolutions/zod-to-openapi').OpenAPIRegistry} registry */
export function registerHealthDocs(registry) {
  registry.registerPath({
    method: 'get',
    path: '/health',
    tags: ['Health'],
    summary: 'Liveness probe — is the API process running?',
    responses: {
      200: {
        description: 'The process is alive',
        content: { 'application/json': { schema: dataEnvelope(LivenessSchema) } },
      },
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/health/ready',
    tags: ['Health'],
    summary: 'Readiness probe — can the API reach its dependencies?',
    responses: {
      200: {
        description: 'All dependencies are reachable',
        content: { 'application/json': { schema: dataEnvelope(ReadinessSchema) } },
      },
      503: {
        description: 'At least one dependency is down',
        content: { 'application/json': { schema: dataEnvelope(ReadinessSchema) } },
      },
    },
  });
}
