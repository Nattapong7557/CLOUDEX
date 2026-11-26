import { randomUUID } from 'node:crypto';

import jwt from 'jsonwebtoken';

import { UnauthorizedError } from '../core/errors.js';

const ALGORITHM = 'HS256';
const ISSUER = 'cloudex';
const AUDIENCE = 'cloudex-api';

/**
 * Signs and verifies short-lived ACCESS tokens (JWT).
 *
 * A JWT is a signed JSON document: anyone can read it, but nobody can change it without the
 * secret. The server can therefore trust its contents without a database lookup.
 *
 * Hardening applied:
 *  - The algorithm is PINNED on verify. Without this, an attacker could send `"alg": "none"`
 *    (no signature) and some libraries would accept it.
 *  - `iss` / `aud` are checked, so a token minted for another system is rejected.
 *  - Only the user ID goes inside (`sub`). Role and status are read from the DB on each request,
 *    so a suspension or role change takes effect immediately instead of after the token expires.
 */
export class JwtService {
  #secret;
  #ttlSeconds;

  /** @param {{ secret: string, accessTokenTtlSeconds: number }} options */
  constructor({ secret, accessTokenTtlSeconds }) {
    this.#secret = secret;
    this.#ttlSeconds = accessTokenTtlSeconds;
  }

  /** @param {string} userId */
  signAccessToken(userId) {
    return jwt.sign({}, this.#secret, {
      algorithm: ALGORITHM,
      subject: userId,
      issuer: ISSUER,
      audience: AUDIENCE,
      expiresIn: this.#ttlSeconds,
      jwtid: randomUUID(),
    });
  }

  /**
   * @param {string} token
   * @returns {{ userId: string }}
   * @throws {UnauthorizedError} TOKEN_EXPIRED | INVALID_TOKEN
   */
  verifyAccessToken(token) {
    try {
      const payload = jwt.verify(token, this.#secret, {
        algorithms: [ALGORITHM],
        issuer: ISSUER,
        audience: AUDIENCE,
      });
      return { userId: payload.sub };
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        throw new UnauthorizedError('Access token expired', { code: 'TOKEN_EXPIRED' });
      }
      throw new UnauthorizedError('Invalid access token', { code: 'INVALID_TOKEN' });
    }
  }
}
