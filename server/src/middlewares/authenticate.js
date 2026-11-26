import { ForbiddenError, UnauthorizedError } from '../core/errors.js';
import { UserStatus } from '../modules/users/users.repository.js';

export const ACCESS_TOKEN_COOKIE = 'cx_at';

/**
 * Builds the `authenticate` middleware: proves WHO is calling.
 *
 * 1. Reads the access token from the httpOnly cookie (JavaScript in the page cannot read it → XSS
 *    cannot steal it).
 * 2. Verifies the JWT signature and expiry.
 * 3. Loads the user from the DB on every request — so suspending a user or changing a role takes
 *    effect immediately, not when the token expires.
 * 4. Attaches a minimal `req.user` for the next handlers.
 *
 * @param {object} deps
 * @param {import('../security/jwtService.js').JwtService} deps.jwtService
 * @param {import('../modules/users/users.repository.js').UsersRepository} deps.usersRepository
 */
export function createAuthenticate({ jwtService, usersRepository }) {
  return async function authenticate(req, _res, next) {
    const token = req.cookies?.[ACCESS_TOKEN_COOKIE];
    if (!token) throw new UnauthorizedError();

    const { userId } = jwtService.verifyAccessToken(token);
    const user = await usersRepository.findById(userId);

    // Deleted user with a still-valid token → treat exactly like a bad token.
    if (!user) throw new UnauthorizedError('Invalid access token', { code: 'INVALID_TOKEN' });
    if (user.status === UserStatus.SUSPENDED) {
      throw new ForbiddenError('This account has been suspended', { code: 'ACCOUNT_SUSPENDED' });
    }

    req.user = { id: user.id, email: user.email, displayName: user.displayName, role: user.role };
    next();
  };
}

/**
 * Proves WHAT the caller may do (Role-Based Access Control). Must run after `authenticate`.
 * @param {...('customer'|'admin')} allowedRoles
 */
export function authorize(...allowedRoles) {
  return function authorizeRole(req, _res, next) {
    if (!req.user) return next(new UnauthorizedError());
    if (!allowedRoles.includes(req.user.role)) return next(new ForbiddenError());
    return next();
  };
}
