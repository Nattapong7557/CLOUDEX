import { NotFoundError } from '../core/errors.js';

/** Catches every request that matched no route and forwards a 404 to the error handler. */
export function notFound(req, _res, next) {
  next(new NotFoundError(`Route ${req.method} ${req.path} not found`, { code: 'ROUTE_NOT_FOUND' }));
}
