import { AuditAction } from '../activity/activityLogger.js';
import { toPublicActivity, toPublicAdminUser, toPublicDriveAccount } from './admin.schemas.js';

export class AdminController {
  #adminService;
  #activityLogger;

  /**
   * @param {object} deps
   * @param {import('./admin.service.js').AdminService} deps.adminService
   * @param {import('../activity/activityLogger.js').ActivityLogger} deps.activityLogger
   */
  constructor({ adminService, activityLogger }) {
    this.#adminService = adminService;
    this.#activityLogger = activityLogger;
  }

  stats = async (_req, res) => {
    res.json({ data: { stats: await this.#adminService.stats() } });
  };

  listUsers = async (req, res) => {
    const { q, ...rest } = req.valid.query;
    const { items, nextCursor } = await this.#adminService.listUsers({ search: q, ...rest });
    res.json({ data: { items: items.map(toPublicAdminUser), nextCursor } });
  };

  getUser = async (req, res) => {
    const { user, driveAccounts } = await this.#adminService.getUser(req.valid.params.id);
    res.json({
      data: {
        user: toPublicAdminUser(user),
        driveAccounts: driveAccounts.map(toPublicDriveAccount),
      },
    });
  };

  updateUser = async (req, res) => {
    const { user, driveAccounts } = await this.#adminService.updateUser(
      req.user.id,
      req.valid.params.id,
      req.valid.body,
    );
    // Admin actions are audited like everything else — admins are accountable too.
    this.#activityLogger.record(req, AuditAction.ADMIN_USER_UPDATED, {
      targetType: 'user',
      targetId: user.id,
      metadata: req.valid.body,
    });
    res.json({
      data: {
        user: toPublicAdminUser(user),
        driveAccounts: driveAccounts.map(toPublicDriveAccount),
      },
    });
  };

  deleteUser = async (req, res) => {
    await this.#adminService.deleteUser(req.user.id, req.valid.params.id);
    this.#activityLogger.record(req, AuditAction.ADMIN_USER_DELETED, {
      targetType: 'user',
      targetId: req.valid.params.id,
    });
    res.status(204).end();
  };

  listActivity = async (req, res) => {
    const { items, nextCursor } = await this.#adminService.listActivity(req.valid.query);
    res.json({ data: { items: items.map(toPublicActivity), nextCursor } });
  };
}
