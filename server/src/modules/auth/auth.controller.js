import { AuditAction } from '../activity/activityLogger.js';
import { toPublicUser } from '../users/users.presenter.js';

/** Login failures worth keeping in the audit trail (e.g. to spot password guessing). */
const AUDITED_LOGIN_FAILURES = new Set([
  'INVALID_CREDENTIALS',
  'ACCOUNT_SUSPENDED',
  'TOO_MANY_REQUESTS',
]);

/**
 * HTTP adapter for AuthService: reads validated input, calls the service, writes cookies and JSON.
 * Tokens travel ONLY in httpOnly cookies — never in the JSON body — so frontend JavaScript never
 * touches them.
 */
export class AuthController {
  #authService;
  #authCookies;
  #activityLogger;

  /**
   * @param {object} deps
   * @param {import('./auth.service.js').AuthService} deps.authService
   * @param {import('./authCookies.js').AuthCookies} deps.authCookies
   * @param {import('../activity/activityLogger.js').ActivityLogger} deps.activityLogger
   */
  constructor({ authService, authCookies, activityLogger }) {
    this.#authService = authService;
    this.#authCookies = authCookies;
    this.#activityLogger = activityLogger;
  }

  register = async (req, res) => {
    const { user, session } = await this.#authService.register(req.valid.body, clientContext(req));
    this.#authCookies.setSession(res, session);
    this.#activityLogger.record(req, AuditAction.REGISTER, { userId: user.id });
    res.status(201).json({ data: { user: toPublicUser(user) } });
  };

  login = async (req, res) => {
    try {
      const { user, session } = await this.#authService.login(req.valid.body, clientContext(req));
      this.#authCookies.setSession(res, session);
      this.#activityLogger.record(req, AuditAction.LOGIN, { userId: user.id });
      res.json({ data: { user: toPublicUser(user) } });
    } catch (err) {
      // The attempted email is deliberately NOT logged: it is personal data, and failed attempts
      // often contain a password typed into the email field by mistake.
      if (AUDITED_LOGIN_FAILURES.has(err.code)) {
        this.#activityLogger.record(req, AuditAction.LOGIN_FAILED, {
          userId: null,
          metadata: { reason: err.code },
        });
      }
      throw err;
    }
  };

  refresh = async (req, res) => {
    try {
      const { user, session } = await this.#authService.refresh(
        this.#authCookies.readRefreshToken(req),
        clientContext(req),
      );
      this.#authCookies.setSession(res, session);
      res.json({ data: { user: toPublicUser(user) } });
    } catch (err) {
      // A dead session must not linger in the browser — except on a harmless concurrent-refresh
      // race, where the other request already set fresh cookies we must keep.
      if (err.code !== 'REFRESH_TOKEN_ROTATED') this.#authCookies.clearSession(res);
      throw err;
    }
  };

  logout = async (req, res) => {
    const userId = await this.#authService.logout(this.#authCookies.readRefreshToken(req));
    this.#authCookies.clearSession(res);
    if (userId) this.#activityLogger.record(req, AuditAction.LOGOUT, { userId });
    res.status(204).end();
  };

  me = async (req, res) => {
    const user = await this.#authService.getCurrentUser(req.user.id);
    res.json({ data: { user: toPublicUser(user) } });
  };

  changePassword = async (req, res) => {
    const { user, session } = await this.#authService.changePassword(
      req.user.id,
      req.valid.body,
      clientContext(req),
    );
    this.#authCookies.setSession(res, session);
    this.#activityLogger.record(req, AuditAction.PASSWORD_CHANGED, { userId: user.id });
    res.json({ data: { user: toPublicUser(user) } });
  };
}

/** Metadata stored with a refresh token so users/admins can see where a session came from. */
function clientContext(req) {
  return { userAgent: req.get('user-agent')?.slice(0, 500), ip: req.ip };
}
