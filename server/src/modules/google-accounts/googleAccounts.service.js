import { timingSafeEqual } from 'node:crypto';

import { AppError, NotFoundError } from '../../core/errors.js';
import { DRIVE_SCOPE } from '../../integrations/google/googleOAuthClient.js';
import { generateOpaqueToken, hashOpaqueToken } from '../../security/opaqueToken.js';
import { tokenContext } from './googleAccountAuth.js';
import { toAccountQuota } from './storageQuota.js';

const STATE_TTL_MS = 10 * 60 * 1000;

/**
 * A failed OAuth callback. The browser is redirected back to the app with `reason` = this code,
 * so the UI can explain what happened.
 */
export class OAuthCallbackError extends AppError {
  constructor(code, message = 'Google account connection failed') {
    super(message, { statusCode: 400, code });
  }
}

/**
 * Use cases for linking Google Drive accounts to a CLOUDEX user.
 *
 * CONNECT FLOW (OAuth 2.0 Authorization Code + PKCE)
 *  1. startConnection   → random `state` + PKCE pair; state hash + verifier stored in DB;
 *                         raw state also set as a browser cookie by the controller.
 *  2. User consents at Google, Google redirects back with `?code&state`.
 *  3. completeConnection → state must match the cookie (same browser) AND exist in the DB
 *                         (same flow, unexpired, single use) → exchange code + verifier for tokens
 *                         → verify Drive permission was granted → encrypt tokens → save.
 */
export class GoogleAccountsService {
  #googleAccountsRepository;
  #oauthStatesRepository;
  #googleOAuthClient;
  #googleDriveApi;
  #googleAccountAuth;
  #tokenCipher;
  #logger;
  #now;
  #onAccountConnected;

  /**
   * @param {object} deps
   * @param {import('./googleAccounts.repository.js').GoogleAccountsRepository} deps.googleAccountsRepository
   * @param {import('./oauthStates.repository.js').OAuthStatesRepository} deps.oauthStatesRepository
   * @param {import('../../integrations/google/googleOAuthClient.js').GoogleOAuthClient} deps.googleOAuthClient
   * @param {import('../../integrations/google/googleDriveApi.js').GoogleDriveApi} deps.googleDriveApi
   * @param {import('./googleAccountAuth.js').GoogleAccountAuth} deps.googleAccountAuth
   * @param {import('../../security/tokenCipher.js').TokenCipher} deps.tokenCipher
   * @param {import('pino').Logger} deps.logger
   * @param {() => Date} [deps.now]
   * @param {(account: import('./googleAccounts.repository.js').GoogleAccount) => Promise<void>} [deps.onAccountConnected]
   *   Observer hook, e.g. "start the first sync". Keeps this module unaware of the sync module
   *   (which itself depends on this one) — no circular dependency.
   */
  constructor({
    googleAccountsRepository,
    oauthStatesRepository,
    googleOAuthClient,
    googleDriveApi,
    googleAccountAuth,
    tokenCipher,
    logger,
    now = () => new Date(),
    onAccountConnected = async () => {},
  }) {
    this.#onAccountConnected = onAccountConnected;
    this.#googleAccountsRepository = googleAccountsRepository;
    this.#oauthStatesRepository = oauthStatesRepository;
    this.#googleOAuthClient = googleOAuthClient;
    this.#googleDriveApi = googleDriveApi;
    this.#googleAccountAuth = googleAccountAuth;
    this.#tokenCipher = tokenCipher;
    this.#logger = logger;
    this.#now = now;
  }

  /**
   * @param {string} userId
   * @param {{ loginHint?: string }} [options]  Pre-selects an account (used for "reconnect").
   * @returns {Promise<{ authorizationUrl: string, state: string }>}
   */
  async startConnection(userId, { loginHint } = {}) {
    const state = generateOpaqueToken();
    const { codeVerifier, codeChallenge } = await this.#googleOAuthClient.createPkcePair();

    await this.#oauthStatesRepository.create({
      userId,
      stateHash: hashOpaqueToken(state),
      codeVerifier,
      expiresAt: new Date(this.#now().getTime() + STATE_TTL_MS),
    });

    const authorizationUrl = this.#googleOAuthClient.buildAuthorizationUrl({
      state,
      codeChallenge,
      loginHint,
    });
    return { authorizationUrl, state };
  }

  /**
   * @param {{ state?: string, browserState?: string, code?: string, error?: string }} callback
   * @returns {Promise<import('./googleAccounts.repository.js').GoogleAccount>}
   * @throws {OAuthCallbackError}
   */
  async completeConnection({ state, browserState, code, error }) {
    // 1. Same browser that started the flow? Blocks "OAuth CSRF": an attacker cannot trick a victim
    //    into linking the victim's Drive to the ATTACKER's CLOUDEX account.
    if (!state || !browserState || !safeEqual(state, browserState)) {
      throw new OAuthCallbackError('STATE_MISMATCH');
    }

    // 2. A flow we started, still fresh, never used before.
    const flow = await this.#oauthStatesRepository.consume(hashOpaqueToken(state));
    if (!flow) throw new OAuthCallbackError('STATE_INVALID');
    if (flow.expiresAt <= this.#now()) throw new OAuthCallbackError('STATE_EXPIRED');

    // 3. The user may have pressed "Cancel" on Google's consent screen.
    if (error) {
      throw new OAuthCallbackError(error === 'access_denied' ? 'ACCESS_DENIED' : 'GOOGLE_ERROR');
    }
    if (!code) throw new OAuthCallbackError('GOOGLE_ERROR');

    let grant;
    try {
      grant = await this.#googleOAuthClient.exchangeCode({ code, codeVerifier: flow.codeVerifier });
    } catch (err) {
      this.#logger.warn({ err }, 'Google authorization code exchange failed');
      throw new OAuthCallbackError('CODE_EXCHANGE_FAILED');
    }

    // 4. Google lets users untick individual permissions. Without Drive access the account is
    //    useless to CLOUDEX — give the grant back instead of keeping a token we cannot use.
    if (!grant.scopes.includes(DRIVE_SCOPE)) {
      await this.#revokeQuietly(grant.refreshToken ?? grant.accessToken);
      throw new OAuthCallbackError('DRIVE_PERMISSION_DENIED');
    }

    const owner = { userId: flow.userId, googleSub: grant.profile.googleSub };
    const refreshToken = grant.refreshToken ?? (await this.#existingRefreshToken(owner));
    if (!refreshToken) {
      await this.#revokeQuietly(grant.accessToken);
      throw new OAuthCallbackError('MISSING_REFRESH_TOKEN');
    }

    const account = await this.#googleAccountsRepository.upsertConnection({
      ...owner,
      email: grant.profile.email,
      displayName: grant.profile.displayName,
      accessTokenEnc: this.#tokenCipher.encrypt(
        grant.accessToken,
        tokenContext(owner, 'access_token'),
      ),
      refreshTokenEnc: this.#tokenCipher.encrypt(
        refreshToken,
        tokenContext(owner, 'refresh_token'),
      ),
      tokenExpiresAt: grant.expiresAt,
      scopes: grant.scopes,
      quota: await this.#fetchQuotaQuietly(grant, refreshToken),
    });

    try {
      await this.#onAccountConnected(account);
    } catch (err) {
      // The account IS linked; a failure to kick off follow-up work must not undo that.
      this.#logger.error({ err, accountId: account.id }, 'onAccountConnected hook failed');
    }
    return account;
  }

  /** @param {string} userId */
  listAccounts(userId) {
    return this.#googleAccountsRepository.listByUser(userId);
  }

  /**
   * Unlinks an account: revokes the grant at Google (best effort) and deletes the account — its
   * cached file metadata goes with it through ON DELETE CASCADE.
   */
  async disconnect(userId, accountId) {
    const account = await this.#googleAccountsRepository.findByIdForUser(accountId, userId);
    if (!account) throw new NotFoundError('Google account not found');

    try {
      await this.#googleOAuthClient.revoke(this.#googleAccountAuth.decryptRefreshToken(account));
    } catch (err) {
      // Never block the user from removing an account because Google is unreachable.
      this.#logger.warn({ err, accountId }, 'Could not revoke Google grant during disconnect');
    }
    await this.#googleAccountsRepository.deleteByIdForUser(accountId, userId);
  }

  async #existingRefreshToken(owner) {
    const existing = await this.#googleAccountsRepository.findByUserAndSub(
      owner.userId,
      owner.googleSub,
    );
    return existing ? this.#googleAccountAuth.decryptRefreshToken(existing) : null;
  }

  async #fetchQuotaQuietly(grant, refreshToken) {
    try {
      const auth = this.#googleOAuthClient.createAuthorizedClient(
        { accessToken: grant.accessToken, refreshToken, expiresAt: grant.expiresAt },
        () => {},
      );
      return toAccountQuota(await this.#googleDriveApi.getStorageQuota(auth));
    } catch (err) {
      // Quota is nice to have; the next sync fills it in.
      this.#logger.warn({ err }, 'Could not read Drive storage quota on connect');
      return null;
    }
  }

  async #revokeQuietly(token) {
    if (!token) return;
    try {
      await this.#googleOAuthClient.revoke(token);
    } catch (err) {
      this.#logger.warn({ err }, 'Could not revoke unusable Google grant');
    }
  }
}

/** Constant-time string comparison — response timing reveals nothing about how much matched. */
function safeEqual(a, b) {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  return bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB);
}
