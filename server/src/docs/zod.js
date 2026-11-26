import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';

/**
 * Single shared Zod instance with the `.openapi()` extension installed.
 *
 * Every schema in the app imports `z` from HERE, so the same schema object is used for
 * (1) validating requests at runtime and (2) generating the Swagger documentation.
 * One source of truth → the docs can never drift away from what the API really accepts.
 */
extendZodWithOpenApi(z);

export { z };
