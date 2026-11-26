import { AppError, BadRequestError, PayloadTooLargeError } from '../core/errors.js';

/**
 * Central error handler — the ONLY place that turns errors into HTTP responses.
 *
 * Express recognises an error handler by its 4 parameters, so `_next` must stay in the signature.
 * In Express 5, errors thrown (or promises rejected) inside async route handlers arrive here
 * automatically — no try/catch or asyncHandler wrapper needed in controllers.
 */
export function errorHandler(err, req, res, _next) {
  const appError = toAppError(err);

  if (appError.statusCode >= 500) {
    req.log.error({ err }, 'Unhandled error');
  } else {
    req.log.warn({ code: appError.code, message: appError.message }, 'Request failed');
  }

  // If the response already started streaming (e.g. a file download), we cannot send JSON anymore.
  if (res.headersSent) {
    res.destroy(err);
    return;
  }

  res.status(appError.statusCode).json({
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.details !== undefined && { details: appError.details }),
      requestId: req.id,
    },
  });
}

/**
 * Maps any thrown value to an AppError. Unknown errors become a generic 500 so that stack traces,
 * SQL errors or library internals are never revealed to the client.
 */
function toAppError(err) {
  if (err instanceof AppError) return err;

  // Errors raised by express.json() body parsing.
  if (err?.type === 'entity.parse.failed') {
    return new BadRequestError('Request body is not valid JSON', { code: 'MALFORMED_JSON' });
  }
  if (err?.type === 'entity.too.large') {
    return new PayloadTooLargeError();
  }

  return new AppError('Internal server error');
}
