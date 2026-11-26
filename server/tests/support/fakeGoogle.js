import { Readable } from 'node:stream';

import {
  DriveFileNotFoundError,
  InvalidPageTokenError,
} from '../../src/integrations/google/googleDriveApi.js';
import { DRIVE_SCOPE, REQUIRED_SCOPES } from '../../src/integrations/google/googleOAuthClient.js';

/**
 * In-memory stand-in for GoogleOAuthClient. Tests configure which authorization codes are valid
 * and inspect what the app asked Google to do — no network, fully deterministic.
 */
export class FakeGoogleOAuthClient {
  constructor() {
    /** @type {Map<string, import('../../src/integrations/google/googleOAuthClient.js').GoogleGrant>} */
    this.grants = new Map();
    this.exchanges = [];
    this.revoked = [];
    this.pkceCounter = 0;
  }

  /** Registers an authorization code that Google would accept. */
  willGrant(code, overrides = {}) {
    const grant = {
      accessToken: `access-${code}`,
      refreshToken: `refresh-${code}`,
      expiresAt: new Date(Date.now() + 3600 * 1000),
      scopes: [...REQUIRED_SCOPES],
      ...overrides,
      profile: {
        googleSub: 'google-sub-1',
        email: 'drive.one@gmail.com',
        displayName: 'Drive One',
        ...overrides.profile,
      },
    };
    this.grants.set(code, grant);
    return grant;
  }

  async createPkcePair() {
    this.pkceCounter += 1;
    return {
      codeVerifier: `verifier-${this.pkceCounter}`,
      codeChallenge: `challenge-${this.pkceCounter}`,
    };
  }

  buildAuthorizationUrl({ state, codeChallenge, loginHint }) {
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('state', state);
    url.searchParams.set('code_challenge', codeChallenge);
    url.searchParams.set('code_challenge_method', 'S256');
    if (loginHint) url.searchParams.set('login_hint', loginHint);
    return url.toString();
  }

  async exchangeCode({ code, codeVerifier }) {
    this.exchanges.push({ code, codeVerifier });
    const grant = this.grants.get(code);
    if (!grant) throw new Error('invalid_grant');
    return grant;
  }

  createAuthorizedClient(credentials, onTokensRefreshed) {
    return { credentials, onTokensRefreshed };
  }

  async revoke(token) {
    this.revoked.push(token);
  }
}

/**
 * An in-memory Google Drive with a change log, so tests can play out real sync scenarios:
 *  - `addFile()`      → state that exists before the first (full) sync
 *  - `changeFile()` / `removeFile()` → edits AFTER a bookmark, seen by incremental sync
 *  - `forgetFile()`   → a file vanishes without a change entry (only a full sync notices)
 */
export class FakeGoogleDriveApi {
  constructor() {
    // A personal 15 GB Gmail account using 5 GB (4 GB of it in Drive).
    this.quota = {
      usageBytes: 5 * 1024 ** 3,
      usageInDriveBytes: 4 * 1024 ** 3,
      limitBytes: 15 * 1024 ** 3,
    };
    this.rootFolderId = 'root-folder-id';
    this.files = new Map();
    this.changeLog = [];
    this.pageSize = 2; // tiny pages so paging logic is exercised
    this.invalidTokens = new Set();
    this.calls = { fullListings: 0, changeListings: 0 };
    /** Set to an Error to make the next sync fail at its first Google call. */
    this.failNextWith = null;
    /** Milliseconds to pause during a full listing (to test overlapping syncs). */
    this.listingDelayMs = 0;
  }

  addFile(partial) {
    const file = buildFile(partial);
    this.files.set(file.googleFileId, file);
    return file;
  }

  changeFile(googleFileId, patch = {}) {
    const file = buildFile({ ...this.files.get(googleFileId), googleFileId, ...patch });
    this.files.set(googleFileId, file);
    this.changeLog.push({ googleFileId, removed: false, file });
    return file;
  }

  removeFile(googleFileId) {
    this.files.delete(googleFileId);
    this.changeLog.push({ googleFileId, removed: true, file: null });
  }

  forgetFile(googleFileId) {
    this.files.delete(googleFileId);
  }

  async getStorageQuota() {
    if (this.failNextWith) {
      const error = this.failNextWith;
      this.failNextWith = null;
      throw error;
    }
    return this.quota;
  }

  async getRootFolderId() {
    return this.rootFolderId;
  }

  async getStartPageToken() {
    return String(this.changeLog.length);
  }

  async *listOwnedFiles() {
    this.calls.fullListings += 1;
    if (this.listingDelayMs) await new Promise((r) => setTimeout(r, this.listingDelayMs));
    const all = [...this.files.values()];
    for (let i = 0; i < all.length; i += this.pageSize) yield all.slice(i, i + this.pageSize);
  }

  async *listChanges(_auth, pageToken) {
    this.calls.changeListings += 1;
    if (this.invalidTokens.has(pageToken)) throw new InvalidPageTokenError();
    const pending = this.changeLog.slice(Number(pageToken));
    if (pending.length === 0) {
      yield { changes: [], newStartPageToken: String(this.changeLog.length) };
      return;
    }
    for (let i = 0; i < pending.length; i += this.pageSize) {
      const isLast = i + this.pageSize >= pending.length;
      yield {
        changes: pending.slice(i, i + this.pageSize),
        newStartPageToken: isLast ? String(this.changeLog.length) : null,
      };
    }
  }

  // ── File operations ────────────────────────────────────────────────────

  /** Content of files, keyed by Google id (only for files created/seeded with content). */
  contents = new Map();
  updateCalls = [];
  /** Make one named operation fail once: `{ op: 'uploadFile', error }`. */
  failOperation = null;

  #maybeFail(op) {
    if (this.failOperation?.op === op) {
      const { error } = this.failOperation;
      this.failOperation = null;
      throw error;
    }
  }

  #require(googleFileId) {
    if (!this.files.has(googleFileId)) throw new DriveFileNotFoundError();
    return this.files.get(googleFileId);
  }

  setContent(googleFileId, text) {
    this.contents.set(googleFileId, Buffer.from(text));
  }

  async uploadFile(_auth, { name, mimeType, parentGoogleId, body }) {
    const chunks = [];
    for await (const chunk of body) chunks.push(chunk); // throws if the body is destroyed
    this.#maybeFail('uploadFile');
    const file = this.addFile({
      name,
      mimeType,
      parentGoogleId,
      sizeBytes: Buffer.concat(chunks).length,
    });
    this.contents.set(file.googleFileId, Buffer.concat(chunks));
    return file;
  }

  async downloadFile(_auth, googleFileId) {
    this.#maybeFail('downloadFile');
    this.#require(googleFileId);
    return Readable.from([this.contents.get(googleFileId) ?? Buffer.alloc(0)]);
  }

  async exportFile(_auth, googleFileId, exportMimeType) {
    this.#require(googleFileId);
    return Readable.from([Buffer.from(`exported as ${exportMimeType}`)]);
  }

  async updateFile(_auth, googleFileId, changes) {
    this.#maybeFail('updateFile');
    const current = this.#require(googleFileId);
    this.updateCalls.push({ googleFileId, ...changes });
    const updated = {
      ...current,
      ...(changes.name !== undefined && { name: changes.name }),
      ...(changes.trashed !== undefined && { trashed: changes.trashed }),
      ...(changes.addParent && { parentGoogleId: changes.addParent }),
    };
    this.files.set(googleFileId, updated);
    return updated;
  }

  async deleteFile(_auth, googleFileId) {
    this.#require(googleFileId);
    this.files.delete(googleFileId);
    this.contents.delete(googleFileId);
  }
}

let fileCounter = 0;
function buildFile(partial = {}) {
  fileCounter += 1;
  return {
    googleFileId: `file-${fileCounter}`,
    name: `File ${fileCounter}.pdf`,
    mimeType: 'application/pdf',
    sizeBytes: 1024,
    parentGoogleId: 'root-folder-id',
    trashed: false,
    createdTime: '2026-11-01T10:00:00.000Z',
    modifiedTime: '2026-11-20T10:00:00.000Z',
    webViewLink: 'https://drive.google.com/file/d/x/view',
    iconLink: null,
    thumbnailLink: null,
    ...partial,
  };
}

export const WITHOUT_DRIVE_SCOPE = REQUIRED_SCOPES.filter((scope) => scope !== DRIVE_SCOPE);
