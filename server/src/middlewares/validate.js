import { ValidationError } from '../core/errors.js';

const REQUEST_PARTS = /** @type {const} */ (['params', 'query', 'body']);

/**
 * Validates request parts against Zod schemas and exposes the PARSED values on `req.valid`.
 *
 * Controllers must read `req.valid.body` (not `req.body`): the parsed value has been trimmed,
 * coerced and stripped of anything the schema does not declare, so unexpected fields such as
 * `"role": "admin"` can never reach the database (mass-assignment protection).
 *
 * @param {{ params?: import('zod').ZodType, query?: import('zod').ZodType, body?: import('zod').ZodType }} schemas
 */
export function validate(schemas) {
  return (req, _res, next) => {
    const valid = {};
    const issues = [];

    for (const part of REQUEST_PARTS) {
      const schema = schemas[part];
      if (!schema) continue;

      const result = schema.safeParse(req[part] ?? {});
      if (result.success) {
        valid[part] = result.data;
      } else {
        for (const issue of result.error.issues) {
          issues.push({ location: part, path: issue.path.join('.'), message: issue.message });
        }
      }
    }

    if (issues.length > 0) return next(new ValidationError(issues));

    // Merge, don't replace: a route may validate params and body in two separate steps.
    req.valid = { ...req.valid, ...valid };
    return next();
  };
}
