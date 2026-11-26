import { z } from './zod.js';

/** Shape of every error response the API returns. */
export const ErrorResponseSchema = z
  .object({
    error: z.object({
      code: z.string().openapi({ example: 'NOT_FOUND' }),
      message: z.string().openapi({ example: 'Resource not found' }),
      details: z.unknown().optional(),
      requestId: z.string().openapi({ example: '6f1c2a5e-1b7d-4c55-9a4e-2f1f0f3b7c11' }),
    }),
  })
  .openapi('ErrorResponse');

/**
 * Wraps a payload schema in the standard success envelope: `{ "data": ... }`.
 * @template {import('zod').ZodTypeAny} T
 * @param {T} schema
 */
export const dataEnvelope = (schema) => z.object({ data: schema });

/** Reusable response entry for OpenAPI path definitions. */
export const errorResponse = (description) => ({
  description,
  content: { 'application/json': { schema: ErrorResponseSchema } },
});
