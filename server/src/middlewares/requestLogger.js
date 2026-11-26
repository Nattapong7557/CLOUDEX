import { randomUUID } from 'node:crypto';

import { pinoHttp } from 'pino-http';

// Only accept client-supplied request IDs with a safe shape — prevents log injection.
const SAFE_REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

/**
 * Logs every request and gives it a unique ID (`req.id`, `X-Request-Id` header).
 * The same ID appears in error responses, so a user's bug report can be matched to the exact log line.
 *
 * @param {import('pino').Logger} logger
 */
export function createRequestLogger(logger) {
  return pinoHttp({
    logger,
    genReqId(req, res) {
      const incoming = req.headers['x-request-id'];
      const id =
        typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
      res.setHeader('X-Request-Id', id);
      return id;
    },
    customLogLevel(_req, res, err) {
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
    autoLogging: {
      // Health probes run constantly; logging them would bury real traffic.
      ignore: (req) => req.url.startsWith('/api/v1/health'),
    },
    serializers: {
      // Strip the query string: OAuth callbacks carry `?code=…&state=…`, which are secrets.
      req: (req) => ({ id: req.id, method: req.method, path: req.url.split('?')[0] }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  });
}
