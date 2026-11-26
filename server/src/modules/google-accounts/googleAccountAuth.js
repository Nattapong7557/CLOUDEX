import { AppError } from '../../core/errors.js';
import { GoogleReauthRequiredError } from '../../integrations/google/googleErrors.js';
import { TokenDecryptionError } from '../../security/tokenCipher.js';

/**
 * Encryption context for a token. Binds the ciphertext to one user + one Google account + one
 * token type, so it cannot be moved to another row or column and still decrypt.
 *
 * @param {{ userId: string, googleSub: string }} owner
 * @param {'access_token'|'refresh_token'} kind
 */
export const tokenContext = ({ userId, googleSub }, kind) =>
  `google_accounts:${userId}:${googleSub}:${kind}`;

export class GoogleReauthRequired extends AppError {
  constructor() {
    super('This Google account must be reconnected', {
      statusCode: 409,
      code: 'GOOGLE_REAUTH_REQUIRED',
    });
  }
}

/**
 * The ONLY place where stored Google tokens are decrypted and used.
 *
 * It hands out authorized clients for a linked account, persists access tokens that Google
 * refreshes in the background, and turns "access revoked/expired" into a clear account status
 * (`reauth_required`) instead of an endless stream of failing API calls.
 */
export class GoogleAccountAuth {
  #tokenCipher;
  #googleOAuthClient;
  #googleAccountsRepository;
  #logger;
  #onReauthRequired;

  /**
   * @param {object} deps
   * @param {import('../../security/tokenCipher.js').TokenCipher} deps.tokenCipher
   * @param {import('../../integrations/google/googleOAuthClient.js').GoogleOAuthClient} deps.googleOAuthClient
   * @param {import('./googleAccounts.repository.js').GoogleAccountsRepository} deps.googleAccountsRepository
   * @param {import('pino').Logger} deps.logger
   * @param {(account: object) => Promise<void>} [deps.onReauthRequired]  e.g. notify the owner
   */
  constructor({
    tokenCipher,
    googleOAuthClient,
    googleAccountsRepository,
    logger,
    onReauthRequired = async () => {},
  }) {
    this.#tokenCipher = tokenCipher;
    this.#googleOAuthClient = googleOAuthClient;
    this.#googleAccountsRepository = googleAccountsRepository;
    this.#logger = logger;
    this.#onReauthRequired = onReauthRequired;
  }

  /**
   * Runs `work` with an authorized client for `account`.
   * @template T
   * @param {import('./googleAccounts.repository.js').GoogleAccount} account
   * @param {(auth: import('google-auth-library').OAuth2Client) => Promise<T>} work
   * @returns {Promise<T>}
   * @throws {GoogleReauthRequired} when the grant is gone — the account is marked accordingly.
   */
  async withAccount(account, work) {
    try {
      return await work(this.#createClient(account));
    } catch (err) {
      if (err instanceof GoogleReauthRequiredError || err instanceof TokenDecryptionError) {
        const changed = await this.#googleAccountsRepository.markReauthRequired(
          account.id,
          'GOOGLE_ACCESS_REVOKED',
        );
        if (changed) await this.#onReauthRequired(account);
        throw new GoogleReauthRequired();
      }
      throw err;
    }
  }

  /** Decrypts the refresh token, e.g. to revoke it. */
  decryptRefreshToken(account) {
    return this.#tokenCipher.decrypt(
      account.refreshTokenEnc,
      tokenContext(account, 'refresh_token'),
    );
  }

  #createClient(account) {
    const accessToken = account.accessTokenEnc
      ? this.#tokenCipher.decrypt(account.accessTokenEnc, tokenContext(account, 'access_token'))
      : null;

    return this.#googleOAuthClient.createAuthorizedClient(
      {
        accessToken,
        refreshToken: this.decryptRefreshToken(account),
        expiresAt: account.tokenExpiresAt,
      },
      ({ accessToken: fresh, expiresAt }) => {
        // Fire-and-forget: a failed save only costs one extra refresh next time.
        this.#googleAccountsRepository
          .updateAccessToken(account.id, {
            accessTokenEnc: this.#tokenCipher.encrypt(fresh, tokenContext(account, 'access_token')),
            expiresAt,
          })
          .catch((err) => this.#logger.error({ err }, 'Failed to persist refreshed Google token'));
      },
    );
  }
}
