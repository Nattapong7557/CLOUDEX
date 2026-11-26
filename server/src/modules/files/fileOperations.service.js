import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../core/errors.js';
import {
  DriveFileNotFoundError,
  DrivePermissionError,
  DriveStorageFullError,
} from '../../integrations/google/googleDriveApi.js';
import { GoogleReauthRequired } from '../google-accounts/googleAccountAuth.js';
import { GoogleAccountStatus } from '../google-accounts/googleAccounts.repository.js';
import { downloadPlan, isPreviewable } from './fileContent.js';

/** Sentinel the API accepts for "the top level of My Drive". */
export const ROOT_FOLDER = 'root';

/**
 * Changing files in Google Drive on the user's behalf.
 *
 * Every operation follows the same steps:
 *  1. AUTHORIZE — look the file up through the user's own accounts (another user's file id simply
 *     isn't found → 404, never "forbidden", so ids are not even confirmed to exist).
 *  2. ACT       — call Google with that account's credentials.
 *  3. REFLECT   — write Google's answer into CLOUDEX's copy immediately, so the UI is correct without
 *                 waiting for the next sync.
 */
export class FileOperationsService {
  #fileQueries;
  #filesRepository;
  #googleAccountsRepository;
  #googleAccountAuth;
  #googleDriveApi;
  #onFolderContentsChanged;

  /**
   * @param {object} deps
   * @param {import('./fileQueries.repository.js').FileQueriesRepository} deps.fileQueries
   * @param {import('./files.repository.js').FilesRepository} deps.filesRepository
   * @param {import('../google-accounts/googleAccounts.repository.js').GoogleAccountsRepository} deps.googleAccountsRepository
   * @param {import('../google-accounts/googleAccountAuth.js').GoogleAccountAuth} deps.googleAccountAuth
   * @param {import('../../integrations/google/googleDriveApi.js').GoogleDriveApi} deps.googleDriveApi
   * @param {(account: object) => Promise<void>} [deps.onFolderContentsChanged]
   *   Called when a folder was trashed/restored/deleted: Google applies that to everything inside it,
   *   so CLOUDEX needs a sync to learn about the children.
   */
  constructor({
    fileQueries,
    filesRepository,
    googleAccountsRepository,
    googleAccountAuth,
    googleDriveApi,
    onFolderContentsChanged = async () => {},
  }) {
    this.#fileQueries = fileQueries;
    this.#filesRepository = filesRepository;
    this.#googleAccountsRepository = googleAccountsRepository;
    this.#googleAccountAuth = googleAccountAuth;
    this.#googleDriveApi = googleDriveApi;
    this.#onFolderContentsChanged = onFolderContentsChanged;
  }

  /**
   * Rename and/or move (within the SAME Google account) as ONE Drive call — so a request that does
   * both can never end half-done (renamed but not moved).
   *
   * @param {{ name?: string, parentId?: string }} changes  parentId: Google folder id or "root"
   */
  async update(userId, fileId, { name, parentId }) {
    return this.#mutate(userId, fileId, async ({ auth, file, account }) => {
      if (file.trashed) {
        throw new ConflictError('Restore the file from the trash first', { code: 'FILE_IN_TRASH' });
      }

      const request = {};
      if (name !== undefined && name !== file.name) request.name = name;
      if (parentId !== undefined) {
        const targetId = await this.#resolveFolder(userId, account, parentId);
        if (file.isFolder) await this.#assertNotIntoItself(account, file, targetId);
        if (targetId !== file.parentGoogleId) {
          request.addParent = targetId;
          request.removeParent = file.parentGoogleId ?? undefined;
        }
      }

      if (Object.keys(request).length === 0) return null; // nothing actually changes
      return this.#googleDriveApi.updateFile(auth, file.googleFileId, request);
    });
  }

  async trash(userId, fileId) {
    return this.#setTrashed(userId, fileId, true);
  }

  async restore(userId, fileId) {
    return this.#setTrashed(userId, fileId, false);
  }

  /**
   * Deletes forever. Only allowed for files already in the trash — the same two-step safety net
   * Google Drive itself uses, so one mis-click can never destroy a file.
   */
  async deletePermanently(userId, fileId) {
    const { file, account } = await this.#load(userId, fileId);
    if (!file.trashed) {
      throw new ConflictError('Move the file to the trash before deleting it permanently', {
        code: 'FILE_NOT_IN_TRASH',
      });
    }
    await this.#withDrive(account, file, (auth) =>
      this.#googleDriveApi.deleteFile(auth, file.googleFileId),
    );
    await this.#filesRepository.deleteByGoogleIds(account.id, [file.googleFileId]);
    if (file.isFolder) await this.#onFolderContentsChanged(account);
  }

  /**
   * Streams a new file into a folder of one of the user's accounts.
   * @param {{ userId: string, accountId: string, parentId: string, name: string, mimeType: string, body: import('node:stream').Readable }} input
   */
  async upload({ userId, accountId, parentId, name, mimeType, body }) {
    const account = await this.#activeAccount(userId, accountId);
    const parentGoogleId = await this.#resolveFolder(userId, account, parentId);

    const uploaded = await this.#withDrive(account, null, (auth) =>
      this.#googleDriveApi.uploadFile(auth, { name, mimeType, parentGoogleId, body }),
    );
    await this.#filesRepository.upsertMany(account.id, [uploaded]);
    return this.#fileQueries.findByGoogleIdForUser(account.id, uploaded.googleFileId, userId);
  }

  /** Best-effort clean-up of a file whose upload was aborted half-way (e.g. size limit hit). */
  async discardUpload(userId, accountId, googleFileId) {
    const account = await this.#activeAccount(userId, accountId);
    await this.#withDrive(account, null, (auth) =>
      this.#googleDriveApi.deleteFile(auth, googleFileId),
    );
    await this.#filesRepository.deleteByGoogleIds(account.id, [googleFileId]);
  }

  /**
   * Opens a file's bytes for download or inline preview.
   * @param {'download'|'preview'} purpose
   * @returns {Promise<{ stream: import('node:stream').Readable, contentType: string, fileName: string }>}
   */
  async openContent(userId, fileId, purpose) {
    const { file, account } = await this.#load(userId, fileId);
    const plan = downloadPlan(file);

    if (plan.kind === 'unsupported') {
      throw new AppError('This item cannot be downloaded — open it in Google instead', {
        statusCode: 409,
        code: file.isFolder ? 'FOLDER_NOT_DOWNLOADABLE' : 'NOT_DOWNLOADABLE',
      });
    }
    if (purpose === 'preview' && (plan.kind !== 'binary' || !isPreviewable(file.mimeType))) {
      throw new AppError('Preview is not available for this file type', {
        statusCode: 415,
        code: 'PREVIEW_NOT_SUPPORTED',
      });
    }

    return this.#withDrive(account, file, async (auth) =>
      plan.kind === 'export'
        ? {
            stream: await this.#googleDriveApi.exportFile(auth, file.googleFileId, plan.mimeType),
            contentType: plan.mimeType,
            fileName: plan.fileName,
          }
        : {
            stream: await this.#googleDriveApi.downloadFile(auth, file.googleFileId),
            contentType: file.mimeType,
            fileName: file.name,
          },
    );
  }

  async #setTrashed(userId, fileId, trashed) {
    let affectsChildren = false;
    let ownerAccount;
    const result = await this.#mutate(userId, fileId, async ({ auth, file, account }) => {
      if (file.trashed === trashed) return null;
      affectsChildren = file.isFolder;
      ownerAccount = account;
      return this.#googleDriveApi.updateFile(auth, file.googleFileId, { trashed });
    });
    if (affectsChildren) await this.#onFolderContentsChanged(ownerAccount);
    return result;
  }

  /**
   * Shared skeleton for operations that change one file and return its new state.
   * `act` returns Google's updated file, or null when nothing needed to change.
   */
  async #mutate(userId, fileId, act) {
    const { file, account } = await this.#load(userId, fileId);
    const updated = await this.#withDrive(account, file, (auth) => act({ auth, file, account }));
    if (!updated) return file;
    await this.#filesRepository.upsertMany(account.id, [updated]);
    return this.#fileQueries.findByIdForUser(fileId, userId);
  }

  async #load(userId, fileId) {
    const file = await this.#fileQueries.findByIdForUser(fileId, userId);
    if (!file) throw new NotFoundError('File not found');
    const account = await this.#activeAccount(userId, file.accountId);
    return { file, account };
  }

  async #activeAccount(userId, accountId) {
    const account = await this.#googleAccountsRepository.findByIdForUser(accountId, userId);
    if (!account) throw new NotFoundError('Google account not found');
    if (account.status !== GoogleAccountStatus.ACTIVE) throw new GoogleReauthRequired();
    return account;
  }

  /** @returns {Promise<string>} Google id of a folder the user may write into */
  async #resolveFolder(userId, account, folderId) {
    if (!account.rootFolderId) {
      throw new ConflictError('This account has not finished its first sync yet', {
        code: 'NOT_SYNCED_YET',
      });
    }
    if (!folderId || folderId === ROOT_FOLDER || folderId === account.rootFolderId) {
      return account.rootFolderId;
    }
    const folder = await this.#fileQueries.findByGoogleIdForUser(account.id, folderId, userId);
    if (!folder || !folder.isFolder || folder.trashed) {
      throw new NotFoundError('Destination folder not found', { code: 'FOLDER_NOT_FOUND' });
    }
    return folder.googleFileId;
  }

  /** A folder cannot be moved into itself or into one of its own sub-folders. */
  async #assertNotIntoItself(account, folder, targetId) {
    if (targetId === account.rootFolderId) return;
    const path = await this.#fileQueries.folderPath(account.id, targetId);
    if (
      targetId === folder.googleFileId ||
      path.some((p) => p.googleFileId === folder.googleFileId)
    ) {
      throw new BadRequestError('A folder cannot be moved into itself', {
        code: 'INVALID_MOVE_TARGET',
      });
    }
  }

  /** Runs a Drive call for `account` and turns Drive's failures into API errors. */
  async #withDrive(account, file, work) {
    try {
      return await this.#googleAccountAuth.withAccount(account, work);
    } catch (err) {
      if (err instanceof DriveFileNotFoundError) {
        // Deleted in Google Drive since the last sync — drop our stale copy too.
        if (file) await this.#filesRepository.deleteByGoogleIds(account.id, [file.googleFileId]);
        throw new NotFoundError('This file no longer exists in Google Drive', {
          code: 'FILE_GONE',
        });
      }
      if (err instanceof DriveStorageFullError) {
        throw new ConflictError('The Google Drive of this account is full', {
          code: 'DRIVE_STORAGE_FULL',
        });
      }
      if (err instanceof DrivePermissionError) {
        throw new ForbiddenError('Google Drive refused this action for this account', {
          code: 'DRIVE_PERMISSION_DENIED',
        });
      }
      throw err;
    }
  }
}
