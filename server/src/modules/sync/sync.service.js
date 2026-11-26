import { NotFoundError } from '../../core/errors.js';
import { InvalidPageTokenError } from '../../integrations/google/googleDriveApi.js';
import { GoogleReauthRequired } from '../google-accounts/googleAccountAuth.js';
import { GoogleAccountStatus } from '../google-accounts/googleAccounts.repository.js';
import { toAccountQuota } from '../google-accounts/storageQuota.js';
import { SyncRunStatus, SyncTrigger } from './syncRuns.repository.js';

export const SyncOutcome = Object.freeze({
  SUCCEEDED: 'succeeded',
  FAILED: 'failed',
  SKIPPED: 'skipped', // another sync of the same account was already running
});

/**
 * Keeps CLOUDEX's copy of Drive metadata in step with Google Drive.
 *
 * FULL SYNC (first time, or when the bookmark is lost)
 *   1. Take a "now" bookmark from Google FIRST.
 *   2. List every owned file, upserting page by page ("mark": each touched row gets synced_at=now).
 *   3. Delete rows not touched in this run ("sweep") — they no longer exist in Drive.
 *   4. Store the bookmark. Anything changed during steps 2–3 is caught by the next incremental run.
 *
 * INCREMENTAL SYNC (every other time)
 *   Ask Google "what changed since <bookmark>?" and apply only that — a handful of rows instead of
 *   re-reading thousands of files. Each page is applied in a transaction; replaying a page after a
 *   crash is harmless because upserts/deletes are idempotent.
 *
 * CONCURRENCY
 *   A PostgreSQL advisory lock per account guarantees a single sync per account at a time, even with
 *   several server processes. A second request is reported as SKIPPED, not queued.
 */
export class SyncService {
  #database;
  #googleAccountsRepository;
  #googleAccountAuth;
  #googleDriveApi;
  #filesRepository;
  #syncRunsRepository;
  #backgroundTasks;
  #logger;
  #events;
  #now;

  /**
   * @param {object} deps
   * @param {import('../../db/database.js').Database} deps.database
   * @param {import('../google-accounts/googleAccounts.repository.js').GoogleAccountsRepository} deps.googleAccountsRepository
   * @param {import('../google-accounts/googleAccountAuth.js').GoogleAccountAuth} deps.googleAccountAuth
   * @param {import('../../integrations/google/googleDriveApi.js').GoogleDriveApi} deps.googleDriveApi
   * @param {import('../files/files.repository.js').FilesRepository} deps.filesRepository
   * @param {import('./syncRuns.repository.js').SyncRunsRepository} deps.syncRunsRepository
   * @param {import('../../core/backgroundTasks.js').BackgroundTasks} deps.backgroundTasks
   * @param {import('pino').Logger} deps.logger
   * @param {() => Date} [deps.now]
   * @param {SyncEvents} [deps.events]  observers, e.g. notifications — sync itself does not know about them
   */
  constructor({
    database,
    googleAccountsRepository,
    googleAccountAuth,
    googleDriveApi,
    filesRepository,
    syncRunsRepository,
    backgroundTasks,
    logger,
    now = () => new Date(),
    events = {},
  }) {
    this.#events = { onSyncFailed: async () => {}, onQuotaRefreshed: async () => {}, ...events };
    this.#database = database;
    this.#googleAccountsRepository = googleAccountsRepository;
    this.#googleAccountAuth = googleAccountAuth;
    this.#googleDriveApi = googleDriveApi;
    this.#filesRepository = filesRepository;
    this.#syncRunsRepository = syncRunsRepository;
    this.#backgroundTasks = backgroundTasks;
    this.#logger = logger;
    this.#now = now;
  }

  /**
   * Synchronises one account and records the run. Never throws for expected failures — the
   * outcome is returned and stored in sync_runs, because a sync usually runs in the background
   * where nobody could catch an exception.
   *
   * @param {string} accountId
   * @param {'initial'|'manual'|'scheduled'} trigger
   * @returns {Promise<{ outcome: 'succeeded'|'failed'|'skipped', itemsChanged?: number, error?: string }>}
   */
  async syncAccount(accountId, trigger) {
    const locked = await this.#database.withAdvisoryLock(`sync:${accountId}`, async () => {
      // Re-read inside the lock: the account may have changed or been deleted meanwhile.
      const account = await this.#googleAccountsRepository.findById(accountId);
      if (!account || account.status !== GoogleAccountStatus.ACTIVE) {
        return { outcome: SyncOutcome.SKIPPED };
      }
      return this.#runRecorded(account, trigger);
    });
    return locked.acquired ? locked.result : { outcome: SyncOutcome.SKIPPED };
  }

  /**
   * Starts syncing the given user's accounts in the background and returns immediately — a full
   * sync of a large Drive can take minutes, far longer than an HTTP request should stay open.
   *
   * @param {string} userId
   * @param {{ accountId?: string, trigger?: 'initial'|'manual' }} [options]
   * @returns {Promise<{ accountIds: string[] }>} accounts a sync was requested for
   * @throws {NotFoundError} if `accountId` does not belong to the user
   */
  async requestSync(userId, { accountId, trigger = SyncTrigger.MANUAL } = {}) {
    const accounts = accountId
      ? [await this.#requireOwnedAccount(userId, accountId)]
      : await this.#googleAccountsRepository.listByUser(userId);

    const eligible = accounts.filter((a) => a.status === GoogleAccountStatus.ACTIVE);
    for (const account of eligible) {
      this.#backgroundTasks.run(`sync:${account.id}`, () => this.syncAccount(account.id, trigger));
    }
    return { accountIds: eligible.map((a) => a.id) };
  }

  /**
   * Syncs every account whose auto-sync interval has elapsed. Called by the scheduler.
   * Accounts are processed one after another to keep Google API usage gentle.
   * @param {number} [limit=20]  Max accounts per tick.
   */
  async syncDueAccounts(limit = 20) {
    const due = await this.#googleAccountsRepository.listDueForSync(this.#now(), limit);
    for (const account of due) {
      await this.syncAccount(account.id, SyncTrigger.SCHEDULED);
    }
    return due.length;
  }

  /**
   * Everything the Sync Status page needs, for the given user only.
   * @param {string} userId
   */
  async getStatus(userId, { recentLimit = 20 } = {}) {
    const accounts = await this.#googleAccountsRepository.listByUser(userId);
    const ids = accounts.map((a) => a.id);
    const [latestRuns, fileCounts, recentRuns] = await Promise.all([
      this.#syncRunsRepository.latestByAccounts(ids),
      this.#filesRepository.countByAccounts(ids),
      this.#syncRunsRepository.listRecentForUser(userId, recentLimit),
    ]);
    return { accounts, latestRuns, fileCounts, recentRuns };
  }

  async #requireOwnedAccount(userId, accountId) {
    const account = await this.#googleAccountsRepository.findByIdForUser(accountId, userId);
    if (!account) throw new NotFoundError('Google account not found');
    return account;
  }

  async #runRecorded(account, trigger) {
    const run = await this.#syncRunsRepository.start(account.id, trigger);
    try {
      const itemsChanged = await this.#googleAccountAuth.withAccount(account, (auth) =>
        this.#synchronise(account, auth),
      );
      await this.#syncRunsRepository.finish(run.id, {
        status: SyncRunStatus.SUCCEEDED,
        itemsChanged,
      });
      return { outcome: SyncOutcome.SUCCEEDED, itemsChanged };
    } catch (err) {
      const errorCode = err instanceof GoogleReauthRequired ? err.code : 'SYNC_FAILED';
      if (errorCode === 'SYNC_FAILED') {
        this.#logger.error({ err, accountId: account.id }, 'Drive sync failed');
        await this.#googleAccountsRepository.recordSyncError(account.id, errorCode);
        await this.#events.onSyncFailed(account);
      }
      await this.#syncRunsRepository.finish(run.id, {
        status: SyncRunStatus.FAILED,
        errorMessage: errorCode,
      });
      return { outcome: SyncOutcome.FAILED, error: errorCode };
    }
  }

  /** @returns {Promise<number>} number of files added, updated or removed */
  async #synchronise(account, auth) {
    await this.#refreshQuota(account, auth);

    if (account.changesPageToken) {
      try {
        return await this.#incrementalSync(account, auth);
      } catch (err) {
        if (!(err instanceof InvalidPageTokenError)) throw err;
        this.#logger.warn({ accountId: account.id }, 'Change bookmark expired — running full sync');
        await this.#googleAccountsRepository.resetChangesPageToken(account.id);
      }
    }
    return this.#fullSync(account, auth);
  }

  async #fullSync(account, auth) {
    // The database's own clock, not the app's: `synced_at` is set by PostgreSQL, and comparing
    // timestamps from two different clocks could wrongly delete rows if they drift apart.
    const startedAt = await this.#database.currentTime();
    const changesPageToken = await this.#googleDriveApi.getStartPageToken(auth);
    const rootFolderId = await this.#googleDriveApi.getRootFolderId(auth);

    let seen = 0;
    for await (const page of this.#googleDriveApi.listOwnedFiles(auth)) {
      await this.#filesRepository.upsertMany(account.id, page);
      seen += page.length;
    }
    const removed = await this.#filesRepository.deleteNotSyncedSince(account.id, startedAt);

    await this.#googleAccountsRepository.recordSyncSuccess(account.id, {
      changesPageToken,
      rootFolderId,
    });
    return seen + removed;
  }

  async #incrementalSync(account, auth) {
    let changed = 0;
    let newStartPageToken = null;

    for await (const page of this.#googleDriveApi.listChanges(auth, account.changesPageToken)) {
      const upserts = page.changes.filter((c) => !c.removed).map((c) => c.file);
      const removals = page.changes.filter((c) => c.removed).map((c) => c.googleFileId);

      await this.#database.transaction(async (tx) => {
        await this.#filesRepository.upsertMany(account.id, upserts, tx);
        await this.#filesRepository.deleteByGoogleIds(account.id, removals, tx);
      });
      changed += page.changes.length;
      newStartPageToken = page.newStartPageToken ?? newStartPageToken;
    }

    await this.#googleAccountsRepository.recordSyncSuccess(account.id, {
      changesPageToken: newStartPageToken ?? account.changesPageToken,
      rootFolderId: null,
    });
    return changed;
  }

  async #refreshQuota(account, auth) {
    const raw = await this.#googleDriveApi.getStorageQuota(auth);
    const quota = toAccountQuota(raw);
    await this.#googleAccountsRepository.updateQuota(account.id, quota);
    await this.#events.onQuotaRefreshed(account, quota);
  }
}

/**
 * @typedef {object} SyncEvents
 * @property {(account: object) => Promise<void>} [onSyncFailed]
 * @property {(account: object, quota: import('../google-accounts/storageQuota.js').AccountQuota) => Promise<void>} [onQuotaRefreshed]
 */
