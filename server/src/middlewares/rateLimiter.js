import { rateLimit } from 'express-rate-limit';

import { TooManyRequestsError } from '../core/errors.js';

/**
 * Limits how many requests one client may make within a time window.
 * Main purpose here: slow down password guessing (brute force / credential stuffing).
 *
 * By default the client is identified by IP address. Pass `keyGenerator` to count something else,
 * e.g. the targeted ACCOUNT — so an attacker rotating through many IPs still cannot hammer one
 * person's password.
 *
 * The counter lives in process memory — correct for a single server instance. Running several
 * instances behind a load balancer would need a shared store (e.g. Redis).
 *
 * @param {{ enabled: boolean, windowMs: number, limit: number, keyGenerator?: (req: import('express').Request) => string }} options
 */
export function createRateLimiter({ enabled, windowMs, limit, keyGenerator }) {
  if (!enabled) return (_req, _res, next) => next();

  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8', // RateLimit / RateLimit-Policy headers tell clients when to retry
    legacyHeaders: false,
    ...(keyGenerator && { keyGenerator }),
    handler: (_req, _res, next) => next(new TooManyRequestsError()),
  });
}
