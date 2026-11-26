import { PassThrough } from 'node:stream';

import { PayloadTooLargeError, ValidationError } from '../../core/errors.js';
import { UploadFieldsSchema } from './files.schemas.js';

/**
 * Custom Multer storage engine that streams the uploaded file STRAIGHT into Google Drive.
 *
 * Multer's built-in engines either buffer the whole file in RAM (MemoryStorage) or write it to the
 * server's disk (DiskStorage) first. Both cost resources proportional to file size and leave copies
 * of user files on our server. Here the bytes only pass through: browser → CLOUDEX → Google.
 *
 * The form must send `accountId` / `parentId` BEFORE the file part — multipart is a stream, so the
 * engine only knows fields that have already arrived when the file starts.
 */
export class DriveUploadStorage {
  #fileOperations;
  #events;

  /**
   * @param {object} deps
   * @param {import('./fileOperations.service.js').FileOperationsService} deps.fileOperations
   * @param {{ onUploadSucceeded?: Function, onUploadFailed?: Function }} [deps.events]
   */
  constructor({ fileOperations, events = {} }) {
    this.#fileOperations = fileOperations;
    this.#events = { onUploadSucceeded: async () => {}, onUploadFailed: async () => {}, ...events };
  }

  /** Called by Multer for each file part. */
  _handleFile(req, file, callback) {
    this.#store(req, file).then(
      async (info) => {
        await this.#events.onUploadSucceeded(req.user.id, info.storedFile);
        callback(null, info);
      },
      async (err) => {
        file.stream.resume(); // drain the rest of the upload so the connection can finish cleanly
        // Not for a cancelled upload (the user knows) or a malformed form (a client bug).
        if (!req.destroyed && !(err instanceof ValidationError)) {
          await this.#events.onUploadFailed(req.user.id, sanitizeFileName(file.originalname));
        }
        callback(err);
      },
    );
  }

  /** Called by Multer if the request fails AFTER this file was stored — undo the upload. */
  _removeFile(req, file, callback) {
    if (!file.uploaded) return callback(null);
    this.#fileOperations
      .discardUpload(req.user.id, file.uploaded.accountId, file.uploaded.googleFileId)
      .then(() => callback(null), callback);
  }

  async #store(req, file) {
    const fields = UploadFieldsSchema.safeParse(req.body ?? {});
    if (!fields.success) {
      throw new ValidationError(
        fields.error.issues.map((issue) => ({
          location: 'body',
          path: issue.path.join('.'),
          message: issue.message,
        })),
        'Send accountId (and optional parentId) before the file',
      );
    }

    // If the file exceeds the size limit, Busboy stops the stream and emits "limit". Destroying
    // the body makes the request to Google fail, so a truncated file is never saved in Drive.
    const body = new PassThrough();
    let tooLarge = false;
    file.stream.on('limit', () => {
      tooLarge = true;
      body.destroy(new PayloadTooLargeError('File is larger than the upload limit'));
    });
    file.stream.pipe(body);

    const stored = await this.#fileOperations.upload({
      userId: req.user.id,
      accountId: fields.data.accountId,
      parentId: fields.data.parentId,
      name: sanitizeFileName(file.originalname),
      mimeType: file.mimetype || 'application/octet-stream',
      body,
    });

    if (tooLarge) {
      // Google finished anyway with partial data — remove it.
      await this.#fileOperations.discardUpload(req.user.id, stored.accountId, stored.googleFileId);
      throw new PayloadTooLargeError('File is larger than the upload limit');
    }

    return {
      storedFile: stored,
      uploaded: { accountId: stored.accountId, googleFileId: stored.googleFileId },
    };
  }
}

/**
 * Keeps the name the user chose, minus anything that could cause trouble downstream:
 * control characters (incl. newlines), path parts sent by some browsers, excess length.
 */
export function sanitizeFileName(name) {
  const base = String(name ?? '')
    .split(/[\\/]/)
    .pop()
    // eslint-disable-next-line no-control-regex -- removing control characters is the point
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim()
    .slice(0, 255);
  return base || 'untitled';
}
