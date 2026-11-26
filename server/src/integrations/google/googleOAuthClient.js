import { google } from 'googleapis';

import { GoogleReauthRequiredError, isInvalidGrant } from './googleErrors.js';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';

/**
 * Scopes CLOUDEX asks for — the minimum needed:
 *  - openid / email / profile → identify WHICH Google account was connected
 *  - drive → see and manage every file in that Drive (the narrower `drive.file` only covers files
 *    created by this app, which would defeat the purpose of a unified view)
 */
export const REQUIRED_SCOPES = Object.freeze(['openid', 'email', 'profile', DRIVE_SCOPE]);

/**
 * Adapter around Google's OAuth 2.0 library. The rest of the app depends on THIS small interface,
 * not on `googleapis` directly — so tests can swap in a fake, and a library upgrade touches one
 * file (Adapter pattern + Dependency Inversion).
 */
export class GoogleOAuthClient {
  #clientId;
  #clientSecret;
  #redirectUri;

  /** @param {{ clientId: string, clientSecret: string, redirectUri: string }} config */
  constructor({ clientId, clientSecret, redirectUri }) {
    this.#clientId = clientId;
    this.#clientSecret = clientSecret;
    this.#redirectUri = redirectUri;
  }

  /**
   * PKCE pair: the verifier stays on our server, only its SHA-256 hash (challenge) goes to Google.
   * An attacker who intercepts the authorization code still cannot redeem it without the verifier.
   * @returns {Promise<{ codeVerifier: string, codeChallenge: string }>}
   */
  async createPkcePair() {
    const { codeVerifier, codeChallenge } = await this.#newClient().generateCodeVerifierAsync();
    return { codeVerifier, codeChallenge };
  }

  /**
   * @param {{ state: string, codeChallenge: string, loginHint?: string }} options
   * @returns {string} URL of Google's consent screen.
   */
  buildAuthorizationUrl({ state, codeChallenge, loginHint }) {
    return this.#newClient().generateAuthUrl({
      access_type: 'offline', // we need a refresh token to work while the user is away
      prompt: 'consent select_account', // always return a refresh token; let user pick the account
      scope: [...REQUIRED_SCOPES],
      include_granted_scopes: false,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      login_hint: loginHint,
    });
  }

  /**
   * Exchanges the one-time authorization code for tokens and identifies the Google account.
   * @param {{ code: string, codeVerifier: string }} input
   * @returns {Promise<GoogleGrant>}
   */
  async exchangeCode({ code, codeVerifier }) {
    const client = this.#newClient();
    const { tokens } = await client.getToken({ code, codeVerifier });

    // The ID token is a signed JWT from Google; verifying it proves who the account belongs to.
    const ticket = await client.verifyIdToken({
      idToken: tokens.id_token,
      audience: this.#clientId,
    });
    const profile = ticket.getPayload();

    return {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? null,
      expiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
      scopes: (tokens.scope ?? '').split(' ').filter(Boolean),
      profile: {
        googleSub: profile.sub,
        email: profile.email,
        displayName: profile.name ?? profile.email,
      },
    };
  }

  /**
   * Builds an OAuth client that signs Drive API calls for one account. When the access token has
   * expired, the library refreshes it automatically and calls `onTokensRefreshed` so the new token
   * can be persisted.
   *
   * @param {{ accessToken: string | null, refreshToken: string, expiresAt: Date | null }} credentials
   * @param {(tokens: { accessToken: string, expiresAt: Date | null }) => void} onTokensRefreshed
   */
  createAuthorizedClient({ accessToken, refreshToken, expiresAt }, onTokensRefreshed) {
    const client = this.#newClient();
    client.setCredentials({
      access_token: accessToken ?? undefined,
      refresh_token: refreshToken,
      expiry_date: expiresAt ? expiresAt.getTime() : undefined,
    });
    client.on('tokens', (tokens) => {
      if (!tokens.access_token) return;
      onTokensRefreshed({
        accessToken: tokens.access_token,
        expiresAt: tokens.expiry_date ? new Date(tokens.expiry_date) : null,
      });
    });
    return client;
  }

  /**
   * Revokes a token at Google, so the grant disappears from the user's Google security page too.
   * @param {string} token  A refresh token revokes the whole grant.
   */
  async revoke(token) {
    try {
      await this.#newClient().revokeToken(token);
    } catch (err) {
      // Already revoked/expired — the goal (no valid grant) is reached anyway.
      if (isInvalidGrant(err) || err?.response?.status === 400) return;
      throw err;
    }
  }

  /** Wraps a Google call so an invalid grant becomes a typed, actionable error. */
  static async call(fn) {
    try {
      return await fn();
    } catch (err) {
      if (isInvalidGrant(err)) throw new GoogleReauthRequiredError(err);
      throw err;
    }
  }

  #newClient() {
    return new google.auth.OAuth2(this.#clientId, this.#clientSecret, this.#redirectUri);
  }
}

/**
 * @typedef {object} GoogleGrant
 * @property {string} accessToken
 * @property {string | null} refreshToken
 * @property {Date | null} expiresAt
 * @property {string[]} scopes
 * @property {{ googleSub: string, email: string, displayName: string }} profile
 */
