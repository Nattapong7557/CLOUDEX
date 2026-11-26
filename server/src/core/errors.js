/**
 * Error hierarchy for the whole API.
 *
 * Every *expected* failure (bad input, missing resource, no permission…) is thrown as an AppError
 * subclass. The central error handler turns it into a consistent JSON response, so controllers and
 * services never build error responses themselves.
 *
 * Anything that is NOT an AppError is treated as a bug: the client gets a generic 500 and the real
 * details only go to the server log — internal information never leaks to the client.
 */
export class AppError extends Error {
  /**
   * @param {string} message  Safe, client-facing message.
   * @param {object} [options]
   * @param {number} [options.statusCode=500]
   * @param {string} [options.code='INTERNAL_ERROR']  Stable machine-readable code for the frontend.
   * @param {unknown} [options.details]  Extra client-safe data (e.g. field validation errors).
   * @param {unknown} [options.cause]  Original error, kept for logging only.
   */
  constructor(message, { statusCode = 500, code = 'INTERNAL_ERROR', details, cause } = {}) {
    super(message, { cause });
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', options = {}) {
    super(message, { code: 'BAD_REQUEST', ...options, statusCode: 400 });
  }
}

export class ValidationError extends AppError {
  constructor(details, message = 'Request validation failed') {
    super(message, { code: 'VALIDATION_ERROR', details, statusCode: 400 });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', options = {}) {
    super(message, { code: 'UNAUTHORIZED', ...options, statusCode: 401 });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action', options = {}) {
    super(message, { code: 'FORBIDDEN', ...options, statusCode: 403 });
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', options = {}) {
    super(message, { code: 'NOT_FOUND', ...options, statusCode: 404 });
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource already exists', options = {}) {
    super(message, { code: 'CONFLICT', ...options, statusCode: 409 });
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message = 'Request payload is too large', options = {}) {
    super(message, { code: 'PAYLOAD_TOO_LARGE', ...options, statusCode: 413 });
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests, please try again later', options = {}) {
    super(message, { code: 'TOO_MANY_REQUESTS', ...options, statusCode: 429 });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'Service temporarily unavailable', options = {}) {
    super(message, { code: 'SERVICE_UNAVAILABLE', ...options, statusCode: 503 });
  }
}
