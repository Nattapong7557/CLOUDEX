import { toPublicSyncStatus } from './sync.presenter.js';

export class SyncController {
  #syncService;

  /** @param {{ syncService: import('./sync.service.js').SyncService }} deps */
  constructor({ syncService }) {
    this.#syncService = syncService;
  }

  /**
   * 202 Accepted = "request received, work continues in the background". The client follows
   * progress through GET /sync/status instead of holding a connection open for minutes.
   */
  syncAll = async (req, res) => {
    const { accountIds } = await this.#syncService.requestSync(req.user.id);
    res.status(202).json({ data: { accountIds } });
  };

  syncOne = async (req, res) => {
    const { accountIds } = await this.#syncService.requestSync(req.user.id, {
      accountId: req.valid.params.id,
    });
    res.status(202).json({ data: { accountIds } });
  };

  status = async (req, res) => {
    const status = await this.#syncService.getStatus(req.user.id);
    res.json({ data: toPublicSyncStatus(status) });
  };
}
