import { NotFoundError } from '../../core/errors.js';
import { categorize } from './fileCategories.js';

const ROOT_NAME = 'My Drive';

/**
 * Use cases for viewing files across all of a user's linked Drives.
 * Reads come from CLOUDEX's synced copy, so listing and searching never wait on Google.
 */
export class FilesService {
  #fileQueries;
  #googleAccountsRepository;

  /**
   * @param {object} deps
   * @param {import('./fileQueries.repository.js').FileQueriesRepository} deps.fileQueries
   * @param {import('../google-accounts/googleAccounts.repository.js').GoogleAccountsRepository} deps.googleAccountsRepository
   */
  constructor({ fileQueries, googleAccountsRepository }) {
    this.#fileQueries = fileQueries;
    this.#googleAccountsRepository = googleAccountsRepository;
  }

  /**
   * The unified "All Files" view (also Recent and Trash, via filters).
   * @param {string} userId
   * @param {object} filters  validated query string
   */
  list(userId, filters) {
    return this.#fileQueries.list({
      userId,
      sort: filters.sort,
      limit: filters.limit,
      cursor: filters.cursor,
      trashed: filters.trashed,
      includeFolders: filters.includeFolders,
      accountId: filters.accountId,
      category: filters.type,
      search: filters.q,
      modifiedFrom: filters.modifiedFrom,
      modifiedTo: filters.modifiedTo,
    });
  }

  /**
   * One folder of one account, with the path leading to it — the "My Drives" folder browser.
   * @param {string} userId
   * @param {{ accountId: string, folderId?: string, limit: number, cursor?: string }} input
   */
  async browse(userId, { accountId, folderId, limit, cursor }) {
    const account = await this.#googleAccountsRepository.findByIdForUser(accountId, userId);
    if (!account) throw new NotFoundError('Google account not found');
    if (!account.rootFolderId) {
      throw new NotFoundError('This account has not been synced yet', { code: 'NOT_SYNCED_YET' });
    }

    const isRoot = !folderId || folderId === account.rootFolderId;
    const targetId = isRoot ? account.rootFolderId : folderId;

    let breadcrumb = [];
    let folderName = ROOT_NAME;
    if (!isRoot) {
      breadcrumb = await this.#fileQueries.folderPath(account.id, targetId);
      if (breadcrumb.length === 0) throw new NotFoundError('Folder not found');
      folderName = breadcrumb.at(-1).name;
    }

    const page = await this.#fileQueries.list({
      userId,
      accountId: account.id,
      parentGoogleId: targetId,
      sort: 'folderView',
      trashed: false,
      includeFolders: true,
      limit,
      cursor,
    });

    return {
      account: { id: account.id, email: account.email },
      folder: { googleFileId: targetId, name: folderName, isRoot },
      breadcrumb: [{ googleFileId: account.rootFolderId, name: ROOT_NAME }, ...breadcrumb],
      ...page,
    };
  }

  /**
   * Everything the Dashboard shows, in one request.
   * @param {string} userId
   */
  async summary(userId) {
    const [accounts, stats, recent] = await Promise.all([
      this.#googleAccountsRepository.listByUser(userId),
      this.#fileQueries.statsForUser(userId),
      this.#fileQueries.list({
        userId,
        sort: 'modified',
        trashed: false,
        includeFolders: false,
        limit: 6,
      }),
    ]);

    const byCategory = {};
    for (const { mimeType, count, bytes } of stats.byMimeType) {
      const category = categorize(mimeType);
      byCategory[category] ??= { count: 0, bytes: 0 };
      byCategory[category].count += count;
      byCategory[category].bytes += bytes;
    }
    const folders = byCategory.folder?.count ?? 0;
    const allItems = Object.values(byCategory).reduce((sum, c) => sum + c.count, 0);
    const lastSynced = accounts
      .map((a) => a.lastSyncedAt)
      .filter(Boolean)
      .sort((a, b) => b - a)[0];

    return {
      totals: {
        files: allItems - folders,
        folders,
        trashed: stats.trashedCount,
        accounts: accounts.length,
        accountsNeedingAttention: accounts.filter((a) => a.status !== 'active').length,
        // Bytes of files CLOUDEX can see — comparable across personal and organization accounts.
        storedBytes: Object.values(byCategory).reduce((sum, c) => sum + c.bytes, 0),
        lastSyncedAt: lastSynced ?? null,
      },
      byCategory,
      recentFiles: recent.items,
    };
  }

  /** @returns {Promise<import('./fileQueries.repository.js').FileRow>} */
  async get(userId, fileId) {
    const file = await this.#fileQueries.findByIdForUser(fileId, userId);
    if (!file) throw new NotFoundError('File not found');
    return file;
  }
}
