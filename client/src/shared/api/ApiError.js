/**
 * The single error type the UI deals with. Whatever went wrong — HTTP error, timeout, no network —
 * components receive an ApiError with the same fields the backend error envelope uses.
 */
export class ApiError extends Error {
  /**
   * @param {{ status: number, code: string, message: string, details?: unknown, requestId?: string }} init
   */
  constructor({ status, code, message, details, requestId }) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

/** Converts an Axios error (or anything thrown) into an ApiError. */
export function toApiError(error) {
  if (error instanceof ApiError) return error;

  const response = error?.response;
  if (response) {
    const body = response.data?.error;
    return new ApiError({
      status: response.status,
      // No CLOUDEX error body + 502/503/504 = the API itself is down or restarting (the proxy answered).
      code: body?.code ?? (response.status >= 502 ? 'SERVICE_UNAVAILABLE' : 'HTTP_ERROR'),
      message: body?.message ?? `Request failed with status ${response.status}`,
      details: body?.details,
      requestId: body?.requestId ?? response.headers?.['x-request-id'],
    });
  }

  if (error?.code === 'ECONNABORTED') {
    return new ApiError({ status: 0, code: 'TIMEOUT', message: 'The request timed out' });
  }
  return new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Cannot reach the server' });
}
