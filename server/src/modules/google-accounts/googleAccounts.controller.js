import { AuditAction } from '../activity/activityLogger.js';
import { toPublicGoogleAccount } from './googleAccounts.presenter.js';
import { OAuthCallbackQuerySchema } from './googleAccounts.schemas.js';
import { OAuthCallbackError } from './googleAccounts.service.js';

export const OAUTH_STATE_COOKIE = 'cx_oauth';
const OAUTH_COOKIE_PATH = '/api/v1/google-accounts/oauth';
const OAUTH_COOKIE_MAX_AGE_MS = 10 * 60 * 1000;

/**
 * HTTP adapter for linking Google accounts.
 *
 * The OAuth browser-binding cookie is the one cookie that uses SameSite=Lax instead of Strict:
 * it must survive the top-level redirect coming back FROM accounts.google.com (a cross-site
 * navigation, where Strict cookies are withheld). It is httpOnly, scoped to the callback path,
 * lives 10 minutes and is deleted as soon as the callback runs.
 */
export class GoogleAccountsController {
  #service;
  #appOrigin;
  #cookieSecure;
  #activityLogger;

  /**
   * @param {object} deps
   * @param {import('./googleAccounts.service.js').GoogleAccountsService} deps.googleAccountsService
   * @param {string} deps.appOrigin
   * @param {boolean} deps.cookieSecure
   * @param {import('../activity/activityLogger.js').ActivityLogger} deps.activityLogger
   */
  constructor({ googleAccountsService, appOrigin, cookieSecure, activityLogger }) {
    this.#activityLogger = activityLogger;
    this.#service = googleAccountsService;
    this.#appOrigin = appOrigin;
    this.#cookieSecure = cookieSecure;
  }

  list = async (req, res) => {
    const accounts = await this.#service.listAccounts(req.user.id);
    res.json({ data: { accounts: accounts.map(toPublicGoogleAccount) } });
  };

  connect = async (req, res) => {
    const { authorizationUrl, state } = await this.#service.startConnection(req.user.id, {
      loginHint: req.valid.body.loginHint,
    });
    res.cookie(OAUTH_STATE_COOKIE, state, {
      ...this.#oauthCookieOptions(),
      maxAge: OAUTH_COOKIE_MAX_AGE_MS,
    });
    res.json({ data: { authorizationUrl } });
  };

  /** Google redirects the BROWSER here, so the answer is always a redirect back into the app. */
  callback = async (req, res) => {
    const browserState = req.cookies?.[OAUTH_STATE_COOKIE];
    res.clearCookie(OAUTH_STATE_COOKIE, this.#oauthCookieOptions());

    // Validated here instead of by middleware: even a malformed callback must end in a redirect
    // back to the app, never in a raw JSON error page. Malformed input simply fails the state check.
    const parsed = OAuthCallbackQuerySchema.safeParse(req.query);
    const query = parsed.success ? parsed.data : {};

    try {
      const account = await this.#service.completeConnection({ ...query, browserState });
      // No session cookie on this cross-site redirect — the user comes from the OAuth state.
      this.#activityLogger.record(req, AuditAction.DRIVE_CONNECTED, {
        userId: account.userId,
        targetType: 'google_account',
        targetId: account.id,
      });
      res.redirect(303, this.#drivesUrl({ connect: 'success' }));
    } catch (err) {
      const reason = err instanceof OAuthCallbackError ? err.code : 'INTERNAL_ERROR';
      if (!(err instanceof OAuthCallbackError)) {
        req.log.error({ err }, 'Unexpected error in Google OAuth callback');
      }
      res.redirect(303, this.#drivesUrl({ connect: 'error', reason }));
    }
  };

  disconnect = async (req, res) => {
    await this.#service.disconnect(req.user.id, req.valid.params.id);
    this.#activityLogger.record(req, AuditAction.DRIVE_DISCONNECTED, {
      targetType: 'google_account',
      targetId: req.valid.params.id,
    });
    res.status(204).end();
  };

  #drivesUrl(params) {
    // Only a fixed status code goes into the URL — never an email or other personal data.
    const url = new URL('/drives', this.#appOrigin);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return url.toString();
  }

  #oauthCookieOptions() {
    return {
      httpOnly: true,
      secure: this.#cookieSecure,
      sameSite: 'lax',
      path: OAUTH_COOKIE_PATH,
    };
  }
}
