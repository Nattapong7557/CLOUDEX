import { BadRequestError, ConflictError, NotFoundError } from '../../core/errors.js';

/** Serialises every change that could remove an admin, so two admins cannot demote each other at once. */
const ADMIN_GUARD_LOCK = 'admin:last-admin-guard';

/**
 * Administration use cases, with the safety rules that keep the system manageable:
 *  1. An admin cannot suspend, demote or delete THEMSELVES (no accidental self-lockout).
 *  2. The system always keeps at least one ACTIVE admin.
 *  3. Suspending a user ends all of their sessions immediately.
 *  4. Deleting a user first gives back their Google grants, then removes everything they own.
 */
export class AdminService {
  #database;
  #adminRepository;
  #refreshTokensRepository;
  #googleAccountsRepository;
  #googleAccountAuth;
  #googleOAuthClient;
  #logger;

  /**
   * @param {object} deps
   * @param {import('../../db/database.js').Database} deps.database
   * @param {import('./admin.repository.js').AdminRepository} deps.adminRepository
   * @param {import('../auth/refreshTokens.repository.js').RefreshTokensRepository} deps.refreshTokensRepository
   * @param {import('../google-accounts/googleAccounts.repository.js').GoogleAccountsRepository} deps.googleAccountsRepository
   * @param {import('../google-accounts/googleAccountAuth.js').GoogleAccountAuth} deps.googleAccountAuth
   * @param {import('../../integrations/google/googleOAuthClient.js').GoogleOAuthClient} deps.googleOAuthClient
   * @param {import('pino').Logger} deps.logger
   */
  constructor({
    database,
    adminRepository,
    refreshTokensRepository,
    googleAccountsRepository,
    googleAccountAuth,
    googleOAuthClient,
    logger,
  }) {
    this.#database = database;
    this.#adminRepository = adminRepository;
    this.#refreshTokensRepository = refreshTokensRepository;
    this.#googleAccountsRepository = googleAccountsRepository;
    this.#googleAccountAuth = googleAccountAuth;
    this.#googleOAuthClient = googleOAuthClient;
    this.#logger = logger;
  }

  stats() {
    return this.#adminRepository.systemStats();
  }

  listUsers(query) {
    return this.#adminRepository.listUsers(query);
  }

  async getUser(userId) {
    const user = await this.#adminRepository.findUser(userId);
    if (!user) throw new NotFoundError('User not found');
    const driveAccounts = await this.#adminRepository.driveAccountsOf(userId);
    return { user, driveAccounts };
  }

  /**
   * @param {string} actingAdminId
   * @param {string} userId
   * @param {{ status?: 'active'|'suspended', role?: 'customer'|'admin' }} changes
   */
  async updateUser(actingAdminId, userId, changes) {
    if (userId === actingAdminId) throw cannotTargetSelf();

    await this.#database.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [ADMIN_GUARD_LOCK]);

      const target = await this.#adminRepository.findUser(userId);
      if (!target) throw new NotFoundError('User not found');

      const losesAdminPower =
        target.role === 'admin' &&
        target.status === 'active' &&
        (changes.role === 'customer' || changes.status === 'suspended');
      if (losesAdminPower) await this.#assertAnotherActiveAdmin(userId, tx);

      await this.#adminRepository.updateUser(userId, changes, tx);
      // A suspended user is out NOW: no refresh token keeps working. (Their current access token
      // is already refused, because `authenticate` checks the status on every request.)
      if (changes.status === 'suspended') {
        await this.#refreshTokensRepository.revokeAllForUser(userId, tx);
      }
    });

    return this.getUser(userId);
  }

  async deleteUser(actingAdminId, userId) {
    if (userId === actingAdminId) throw cannotTargetSelf();

    const target = await this.#adminRepository.findUser(userId);
    if (!target) throw new NotFoundError('User not found');

    // Give the Google grants back first (best effort): after deletion the tokens are gone and the
    // grant would stay listed in the person's Google security page forever.
    for (const account of await this.#googleAccountsRepository.listByUser(userId)) {
      try {
        await this.#googleOAuthClient.revoke(this.#googleAccountAuth.decryptRefreshToken(account));
      } catch (err) {
        this.#logger.warn(
          { err, accountId: account.id },
          'Could not revoke grant while deleting user',
        );
      }
    }

    await this.#database.transaction(async (tx) => {
      await tx.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [ADMIN_GUARD_LOCK]);
      if (target.role === 'admin' && target.status === 'active') {
        await this.#assertAnotherActiveAdmin(userId, tx);
      }
      // ON DELETE CASCADE removes sessions, linked accounts, file metadata, settings, notifications.
      // Activity logs stay (user_id → NULL) — the audit trail must survive the account.
      await this.#adminRepository.deleteUser(userId, tx);
    });
  }

  listActivity(query) {
    return this.#adminRepository.listActivity(query);
  }

  async #assertAnotherActiveAdmin(userId, tx) {
    if ((await this.#adminRepository.countOtherActiveAdmins(userId, tx)) === 0) {
      throw new ConflictError('The system must keep at least one active admin', {
        code: 'LAST_ADMIN',
      });
    }
  }
}

function cannotTargetSelf() {
  return new BadRequestError('Admins cannot change or delete their own account here', {
    code: 'CANNOT_MODIFY_SELF',
  });
}
