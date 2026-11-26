import { randomUUID } from 'node:crypto';

import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../core/errors.js';
import { generateOpaqueToken, hashOpaqueToken } from '../../security/opaqueToken.js';
import { UserRole, UserStatus } from '../users/users.repository.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Authentication use cases: register, login, refresh, logout, current user.
 *
 * SESSION MODEL
 *  - Access token  (JWT, ~15 min)  → proves identity on every API call. Short-lived, so a stolen one
 *    is only useful briefly.
 *  - Refresh token (random, 7 days) → exchanged for a new pair when the access token expires.
 *    Stored server-side (as a hash) so it can be revoked at any time.
 *
 * ROTATION + REUSE DETECTION
 *  Every refresh issues a NEW refresh token and retires the old one. All tokens from one login form
 *  a "family". If a retired token is presented again, someone must have copied it — the whole
 *  family is revoked, logging out both the attacker and the victim (who simply logs in again).
 *
 *  A short grace window tolerates the harmless case where two browser tabs refresh at the same
 *  moment: the loser gets REFRESH_TOKEN_ROTATED (retry with the new cookie) instead of a lockout.
 */
export class AuthService {
  #database;
  #usersRepository;
  #refreshTokensRepository;
  #passwordHasher;
  #jwtService;
  #refreshTokenTtlMs;
  #reuseGraceMs;
  #now;
  #dummyHashPromise;

  /**
   * @param {object} deps
   * @param {import('../../db/database.js').Database} deps.database
   * @param {import('../users/users.repository.js').UsersRepository} deps.usersRepository
   * @param {import('./refreshTokens.repository.js').RefreshTokensRepository} deps.refreshTokensRepository
   * @param {import('../../security/passwordHasher.js').BcryptPasswordHasher} deps.passwordHasher
   * @param {import('../../security/jwtService.js').JwtService} deps.jwtService
   * @param {number} deps.refreshTokenTtlDays
   * @param {number} [deps.reuseGraceSeconds=30]
   * @param {() => Date} [deps.now]
   */
  constructor({
    database,
    usersRepository,
    refreshTokensRepository,
    passwordHasher,
    jwtService,
    refreshTokenTtlDays,
    reuseGraceSeconds = 30,
    now = () => new Date(),
  }) {
    this.#database = database;
    this.#usersRepository = usersRepository;
    this.#refreshTokensRepository = refreshTokensRepository;
    this.#passwordHasher = passwordHasher;
    this.#jwtService = jwtService;
    this.#refreshTokenTtlMs = refreshTokenTtlDays * MS_PER_DAY;
    this.#reuseGraceMs = reuseGraceSeconds * 1000;
    this.#now = now;
  }

  /**
   * @param {{ email: string, password: string, displayName: string }} input
   * @param {ClientContext} context
   * @returns {Promise<AuthResult>}
   */
  async register({ email, password, displayName }, context) {
    // Hash BEFORE opening the transaction: bcrypt is slow and must not hold a DB connection.
    const passwordHash = await this.#passwordHasher.hash(password);

    return this.#database.transaction(async (tx) => {
      const user = await this.#usersRepository.create(
        { email, passwordHash, displayName, role: UserRole.CUSTOMER },
        tx,
      );
      const session = await this.#issueSession(user, randomUUID(), context, tx);
      return { user, session };
    });
  }

  /**
   * @param {{ email: string, password: string }} credentials
   * @param {ClientContext} context
   * @returns {Promise<AuthResult>}
   */
  async login({ email, password }, context) {
    const user = await this.#usersRepository.findByEmail(email);

    // Always run bcrypt — even for unknown emails — so response time does not reveal whether an
    // email is registered (user enumeration via timing).
    const hashToCheck = user?.passwordHash ?? (await this.#getDummyHash());
    const passwordMatches = await this.#passwordHasher.verify(password, hashToCheck);

    // Same error for "no such user" and "wrong password" — no hint for attackers.
    if (!user || !passwordMatches) {
      throw new UnauthorizedError('Invalid email or password', { code: 'INVALID_CREDENTIALS' });
    }
    assertActive(user);

    const now = this.#now();
    await this.#usersRepository.updateLastLoginAt(user.id, now);
    const session = await this.#issueSession(user, randomUUID(), context);
    return { user: { ...user, lastLoginAt: now }, session };
  }

  /**
   * Exchanges a valid refresh token for a new access + refresh token pair.
   * @param {string | undefined} rawRefreshToken
   * @param {ClientContext} context
   * @returns {Promise<AuthResult>}
   */
  async refresh(rawRefreshToken, context) {
    if (!rawRefreshToken) {
      throw new UnauthorizedError('Refresh token missing', { code: 'REFRESH_TOKEN_MISSING' });
    }

    const record = await this.#refreshTokensRepository.findByHash(hashOpaqueToken(rawRefreshToken));
    if (!record) {
      throw new UnauthorizedError('Invalid refresh token', { code: 'INVALID_REFRESH_TOKEN' });
    }

    if (record.revokedAt) {
      await this.#handleRetiredToken(record);
    }

    if (record.expiresAt <= this.#now()) {
      throw new UnauthorizedError('Session expired, please log in again', {
        code: 'SESSION_EXPIRED',
      });
    }

    const user = await this.#usersRepository.findById(record.userId);
    if (!user) {
      throw new UnauthorizedError('Invalid refresh token', { code: 'INVALID_REFRESH_TOKEN' });
    }
    if (user.status !== UserStatus.ACTIVE) {
      await this.#refreshTokensRepository.revokeFamily(record.familyId);
      assertActive(user);
    }

    return this.#database.transaction(async (tx) => {
      const session = await this.#issueSession(user, record.familyId, context, tx);
      const rotated = await this.#refreshTokensRepository.markRotated(
        record.id,
        session.refreshTokenId,
        tx,
      );
      // Another request rotated this token a moment ago → throwing rolls back our new token.
      if (!rotated) throw rotatedError();
      return { user, session };
    });
  }

  /**
   * Ends the current login session. Idempotent: an unknown or missing token is not an error.
   * @param {string | undefined} rawRefreshToken
   * @returns {Promise<string | null>} the user whose session ended, if any
   */
  async logout(rawRefreshToken) {
    if (!rawRefreshToken) return null;
    const record = await this.#refreshTokensRepository.findByHash(hashOpaqueToken(rawRefreshToken));
    if (!record) return null;
    await this.#refreshTokensRepository.revokeFamily(record.familyId);
    return record.userId;
  }

  /** @param {string} userId */
  async getCurrentUser(userId) {
    const user = await this.#usersRepository.findById(userId);
    if (!user) throw new NotFoundError('User not found');
    return user;
  }

  /**
   * Changes the password and ends EVERY session of the user (other browsers, other devices —
   * including any an attacker may hold), then starts one fresh session for the current browser.
   *
   * The current password is required even though the user is logged in: an unattended,
   * logged-in laptop must not be enough to take over the account.
   *
   * @returns {Promise<AuthResult>}
   */
  async changePassword(userId, { currentPassword, newPassword }, context) {
    const user = await this.getCurrentUser(userId);
    if (!(await this.#passwordHasher.verify(currentPassword, user.passwordHash))) {
      // 400, not 401: a 401 would make the client think the SESSION expired and try to refresh.
      throw new BadRequestError('Current password is incorrect', {
        code: 'CURRENT_PASSWORD_INCORRECT',
      });
    }
    if (currentPassword === newPassword) {
      throw new BadRequestError('The new password must be different', {
        code: 'PASSWORD_UNCHANGED',
      });
    }

    const passwordHash = await this.#passwordHasher.hash(newPassword);
    return this.#database.transaction(async (tx) => {
      await this.#usersRepository.updatePasswordHash(user.id, passwordHash, tx);
      await this.#refreshTokensRepository.revokeAllForUser(user.id, tx);
      const session = await this.#issueSession(user, randomUUID(), context, tx);
      return { user, session };
    });
  }

  async #handleRetiredToken(record) {
    const retiredForMs = this.#now().getTime() - record.revokedAt.getTime();
    const isConcurrentRefresh = record.replacedById !== null && retiredForMs <= this.#reuseGraceMs;

    if (isConcurrentRefresh) throw rotatedError();

    // A token retired long ago is being replayed → treat as theft.
    await this.#refreshTokensRepository.revokeFamily(record.familyId);
    throw new UnauthorizedError('Session was revoked for security reasons, please log in again', {
      code: 'REFRESH_TOKEN_REUSED',
    });
  }

  /**
   * @returns {Promise<Session>}
   */
  async #issueSession(user, familyId, context, executor) {
    const refreshToken = generateOpaqueToken();
    const refreshTokenExpiresAt = new Date(this.#now().getTime() + this.#refreshTokenTtlMs);

    const { id: refreshTokenId } = await this.#refreshTokensRepository.create(
      {
        userId: user.id,
        familyId,
        tokenHash: hashOpaqueToken(refreshToken),
        expiresAt: refreshTokenExpiresAt,
        userAgent: context.userAgent,
        ip: context.ip,
      },
      executor,
    );

    return {
      accessToken: this.#jwtService.signAccessToken(user.id),
      refreshToken,
      refreshTokenId,
      refreshTokenExpiresAt,
    };
  }

  /** A valid bcrypt hash of a random value, computed once and reused for timing equalisation. */
  #getDummyHash() {
    this.#dummyHashPromise ??= this.#passwordHasher.hash(generateOpaqueToken().slice(0, 32));
    return this.#dummyHashPromise;
  }
}

function assertActive(user) {
  if (user.status !== UserStatus.ACTIVE) {
    throw new ForbiddenError('This account has been suspended', { code: 'ACCOUNT_SUSPENDED' });
  }
}

function rotatedError() {
  return new UnauthorizedError('Refresh token was already rotated, retry the request', {
    code: 'REFRESH_TOKEN_ROTATED',
  });
}

/**
 * @typedef {{ userAgent?: string, ip?: string }} ClientContext
 * @typedef {{ accessToken: string, refreshToken: string, refreshTokenId: string, refreshTokenExpiresAt: Date }} Session
 * @typedef {{ user: import('../users/users.repository.js').User, session: Session }} AuthResult
 */
