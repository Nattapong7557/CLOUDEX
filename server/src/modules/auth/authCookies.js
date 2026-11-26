import { ACCESS_TOKEN_COOKIE } from '../../middlewares/authenticate.js';

export const REFRESH_TOKEN_COOKIE = 'cx_rt';

// Narrow cookie paths: the browser only attaches a cookie to requests under its path.
// The refresh token is therefore never sent with ordinary API calls — only to /auth endpoints —
// which shrinks the number of places it could leak from.
const ACCESS_COOKIE_PATH = '/api';
const REFRESH_COOKIE_PATH = '/api/v1/auth';

/**
 * Owns every detail of how session tokens are stored in the browser.
 *
 *  httpOnly        → JavaScript cannot read the cookie, so an XSS bug cannot steal the session.
 *  secure          → only sent over HTTPS (browsers make an exception for http://localhost).
 *  sameSite=strict → never sent on requests started by another website → blocks CSRF.
 */
export class AuthCookies {
  #secure;
  #accessTtlMs;

  /** @param {{ secure: boolean, accessTokenTtlSeconds: number }} options */
  constructor({ secure, accessTokenTtlSeconds }) {
    this.#secure = secure;
    this.#accessTtlMs = accessTokenTtlSeconds * 1000;
  }

  /**
   * @param {import('express').Response} res
   * @param {import('./auth.service.js').Session} session
   */
  setSession(res, session) {
    res.cookie(ACCESS_TOKEN_COOKIE, session.accessToken, {
      ...this.#baseOptions(),
      path: ACCESS_COOKIE_PATH,
      maxAge: this.#accessTtlMs,
    });
    res.cookie(REFRESH_TOKEN_COOKIE, session.refreshToken, {
      ...this.#baseOptions(),
      path: REFRESH_COOKIE_PATH,
      expires: session.refreshTokenExpiresAt,
    });
  }

  /** @param {import('express').Response} res */
  clearSession(res) {
    res.clearCookie(ACCESS_TOKEN_COOKIE, { ...this.#baseOptions(), path: ACCESS_COOKIE_PATH });
    res.clearCookie(REFRESH_TOKEN_COOKIE, { ...this.#baseOptions(), path: REFRESH_COOKIE_PATH });
  }

  /** @param {import('express').Request} req */
  readRefreshToken(req) {
    return req.cookies?.[REFRESH_TOKEN_COOKIE];
  }

  #baseOptions() {
    return { httpOnly: true, secure: this.#secure, sameSite: 'strict' };
  }
}
