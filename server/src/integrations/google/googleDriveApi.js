import { google } from 'googleapis';

import { GoogleOAuthClient } from './googleOAuthClient.js';

const PAGE_SIZE = 1000; // Drive's maximum — fewer round-trips during a full sync

/** Only the fields CLOUDEX stores. Asking for less makes every call smaller and faster. */
const FILE_FIELDS =
  'id,name,mimeType,size,parents,trashed,ownedByMe,createdTime,modifiedTime,webViewLink,iconLink,thumbnailLink';

/** The bookmark for incremental sync expired or became invalid — a full sync is needed. */
export class InvalidPageTokenError extends Error {
  constructor(cause) {
    super('Drive change-list page token is no longer valid', { cause });
    this.name = 'InvalidPageTokenError';
  }
}

/**
 * Adapter for the Google Drive API v3. Each method receives an authorized OAuth client (one per
 * linked account) and returns plain objects shaped for CLOUDEX — no googleapis types leak out.
 */
export class GoogleDriveApi {
  /**
   * Raw quota figures exactly as Google reports them. Interpreting them (personal vs. an
   * organization's shared pool) is domain logic and lives in the google-accounts module.
   *
   * @param {import('google-auth-library').OAuth2Client} auth
   * @returns {Promise<RawStorageQuota>}
   */
  async getStorageQuota(auth) {
    const { data } = await GoogleOAuthClient.call(() =>
      drive(auth).about.get({ fields: 'storageQuota(limit,usage,usageInDrive)' }),
    );
    const quota = data.storageQuota ?? {};
    return {
      usageBytes: Number(quota.usage ?? 0),
      usageInDriveBytes: Number(quota.usageInDrive ?? 0),
      // Google omits `limit` for accounts with unlimited storage.
      limitBytes: quota.limit ? Number(quota.limit) : null,
    };
  }

  /**
   * The real ID behind the "root" alias of My Drive. Files at the top level list it as their parent,
   * so the folder browser needs it to show the first level.
   * @returns {Promise<string>}
   */
  async getRootFolderId(auth) {
    const { data } = await GoogleOAuthClient.call(() =>
      drive(auth).files.get({ fileId: 'root', fields: 'id' }),
    );
    return data.id;
  }

  /**
   * A bookmark meaning "now". Taken BEFORE a full listing starts, so that changes made while the
   * listing runs are picked up by the next incremental sync instead of being lost.
   * @returns {Promise<string>}
   */
  async getStartPageToken(auth) {
    const { data } = await GoogleOAuthClient.call(() => drive(auth).changes.getStartPageToken({}));
    return data.startPageToken;
  }

  /**
   * Every file OWNED by the account (including trashed ones, for the Trash page), page by page.
   * Files merely shared with the user are excluded — in a university Workspace that would be
   * thousands of other people's files.
   *
   * @returns {AsyncGenerator<DriveFile[]>}
   */
  async *listOwnedFiles(auth) {
    let pageToken;
    do {
      const { data } = await GoogleOAuthClient.call(() =>
        drive(auth).files.list({
          q: "'me' in owners",
          spaces: 'drive',
          pageSize: PAGE_SIZE,
          pageToken,
          fields: `nextPageToken,files(${FILE_FIELDS})`,
        }),
      );
      yield (data.files ?? []).map(toDriveFile);
      pageToken = data.nextPageToken ?? undefined;
    } while (pageToken);
  }

  /**
   * Everything that changed since `pageToken`, page by page. The last page carries the new
   * bookmark to store for next time.
   *
   * @param {import('google-auth-library').OAuth2Client} auth
   * @param {string} pageToken
   * @returns {AsyncGenerator<{ changes: DriveChange[], newStartPageToken: string | null }>}
   * @throws {InvalidPageTokenError}
   */
  async *listChanges(auth, pageToken) {
    let token = pageToken;
    while (token) {
      let data;
      try {
        ({ data } = await GoogleOAuthClient.call(() =>
          drive(auth).changes.list({
            pageToken: token,
            pageSize: PAGE_SIZE,
            spaces: 'drive',
            restrictToMyDrive: true,
            includeRemoved: true,
            fields: `nextPageToken,newStartPageToken,changes(removed,fileId,file(${FILE_FIELDS}))`,
          }),
        ));
      } catch (err) {
        if (isInvalidPageToken(err)) throw new InvalidPageTokenError(err);
        throw err;
      }

      yield {
        changes: (data.changes ?? []).map((change) => ({
          googleFileId: change.fileId,
          // A file that is gone, or that this account no longer owns, leaves CLOUDEX's view.
          removed: Boolean(change.removed) || !change.file || change.file.ownedByMe === false,
          file: change.file ? toDriveFile(change.file) : null,
        })),
        newStartPageToken: data.newStartPageToken ?? null,
      };
      token = data.nextPageToken ?? null;
    }
  }

  /**
   * Streams a file into Drive. Bytes flow request → CLOUDEX → Google without ever being stored on
   * the CLOUDEX server, so memory use stays flat no matter how big the file is.
   *
   * @param {{ name: string, mimeType: string, parentGoogleId: string, body: import('node:stream').Readable }} input
   * @returns {Promise<DriveFile>}
   */
  async uploadFile(auth, { name, mimeType, parentGoogleId, body }) {
    const { data } = await callDrive(() =>
      drive(auth).files.create({
        requestBody: { name, parents: [parentGoogleId] },
        media: { mimeType, body },
        fields: FILE_FIELDS,
      }),
    );
    return toDriveFile(data);
  }

  /**
   * Raw content of a binary file as a stream (nothing is buffered in memory).
   * @returns {Promise<import('node:stream').Readable>}
   */
  async downloadFile(auth, googleFileId) {
    const { data } = await callDrive(() =>
      drive(auth).files.get({ fileId: googleFileId, alt: 'media' }, { responseType: 'stream' }),
    );
    return data;
  }

  /**
   * Google Docs/Sheets/Slides have no "file" to download — they are converted on the fly,
   * e.g. a Google Sheet → .xlsx.
   * @returns {Promise<import('node:stream').Readable>}
   */
  async exportFile(auth, googleFileId, exportMimeType) {
    const { data } = await callDrive(() =>
      drive(auth).files.export(
        { fileId: googleFileId, mimeType: exportMimeType },
        { responseType: 'stream' },
      ),
    );
    return data;
  }

  /**
   * Rename, move (add/remove parent) and trash/restore — Drive does all of them with one call.
   * @param {{ name?: string, trashed?: boolean, addParent?: string, removeParent?: string }} changes
   * @returns {Promise<DriveFile>}
   */
  async updateFile(auth, googleFileId, { name, trashed, addParent, removeParent }) {
    const { data } = await callDrive(() =>
      drive(auth).files.update({
        fileId: googleFileId,
        requestBody: {
          ...(name !== undefined && { name }),
          ...(trashed !== undefined && { trashed }),
        },
        addParents: addParent,
        removeParents: removeParent,
        fields: FILE_FIELDS,
      }),
    );
    return toDriveFile(data);
  }

  /** PERMANENT deletion — skips the trash. Only the owner can do this. */
  async deleteFile(auth, googleFileId) {
    await callDrive(() => drive(auth).files.delete({ fileId: googleFileId }));
  }
}

/** Drive said the file does not exist (deleted elsewhere since the last sync). */
export class DriveFileNotFoundError extends Error {
  constructor(cause) {
    super('File no longer exists in Google Drive', { cause });
    this.name = 'DriveFileNotFoundError';
  }
}

/** The Google account has no storage left. */
export class DriveStorageFullError extends Error {
  constructor(cause) {
    super('Google Drive storage is full', { cause });
    this.name = 'DriveStorageFullError';
  }
}

/** Google refused the action for this account (e.g. not the owner, or a Workspace policy). */
export class DrivePermissionError extends Error {
  constructor(cause) {
    super('Google Drive refused this action', { cause });
    this.name = 'DrivePermissionError';
  }
}

/** Runs a Drive call and translates Google's error responses into typed errors. */
async function callDrive(fn) {
  try {
    return await GoogleOAuthClient.call(fn);
  } catch (err) {
    const status = err?.response?.status ?? err?.code;
    const reasons = (err?.errors ?? err?.response?.data?.error?.errors ?? []).map((e) => e.reason);
    if (status === 404) throw new DriveFileNotFoundError(err);
    if (reasons.includes('storageQuotaExceeded')) {
      throw new DriveStorageFullError(err);
    }
    if (status === 403) throw new DrivePermissionError(err);
    throw err;
  }
}

function drive(auth) {
  return google.drive({ version: 'v3', auth });
}

function isInvalidPageToken(err) {
  const status = err?.response?.status ?? err?.code;
  return status === 404 || status === 410 || (status === 400 && /pageToken/i.test(err?.message));
}

/** @returns {DriveFile} */
function toDriveFile(file) {
  return {
    googleFileId: file.id,
    name: file.name,
    mimeType: file.mimeType,
    sizeBytes: file.size === undefined || file.size === null ? null : Number(file.size),
    parentGoogleId: file.parents?.[0] ?? null,
    trashed: Boolean(file.trashed),
    createdTime: file.createdTime ?? null,
    modifiedTime: file.modifiedTime ?? null,
    webViewLink: file.webViewLink ?? null,
    iconLink: file.iconLink ?? null,
    thumbnailLink: file.thumbnailLink ?? null,
  };
}

/**
 * @typedef {object} RawStorageQuota
 * @property {number} usageBytes  All Google services (Drive + Gmail + Photos). For organizations with
 *   pooled storage, Google reports the WHOLE organization's usage here.
 * @property {number} usageInDriveBytes  This user's own Drive files.
 * @property {number | null} limitBytes  For pooled storage: the organization's limit.
 *
 * @typedef {object} DriveFile
 * @property {string} googleFileId
 * @property {string} name
 * @property {string} mimeType
 * @property {number | null} sizeBytes  null for folders and Google Docs/Sheets/Slides
 * @property {string | null} parentGoogleId
 * @property {boolean} trashed
 * @property {string | null} createdTime  ISO 8601
 * @property {string | null} modifiedTime  ISO 8601
 * @property {string | null} webViewLink
 * @property {string | null} iconLink
 * @property {string | null} thumbnailLink
 *
 * @typedef {object} DriveChange
 * @property {string} googleFileId
 * @property {boolean} removed
 * @property {DriveFile | null} file
 */
