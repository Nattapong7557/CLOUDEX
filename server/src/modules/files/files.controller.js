import { pipeline } from 'node:stream/promises';

import { create as contentDisposition } from 'content-disposition';

import { BadRequestError } from '../../core/errors.js';
import { AuditAction } from '../activity/activityLogger.js';
import { categorize } from './fileCategories.js';
import { toPublicFile } from './files.presenter.js';

/**
 * Security headers for inline previews. Even though only images and PDFs are allowed inline,
 * a second line of defence: the response may not load or run anything, and may only be framed by
 * CLOUDEX itself.
 */
const PREVIEW_CSP =
  "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'";

export class FilesController {
  #filesService;
  #fileOperations;
  #activityLogger;

  /**
   * @param {object} deps
   * @param {import('./files.service.js').FilesService} deps.filesService
   * @param {import('./fileOperations.service.js').FileOperationsService} deps.fileOperations
   * @param {import('../activity/activityLogger.js').ActivityLogger} deps.activityLogger
   */
  constructor({ filesService, fileOperations, activityLogger }) {
    this.#activityLogger = activityLogger;
    this.#filesService = filesService;
    this.#fileOperations = fileOperations;
  }

  list = async (req, res) => {
    const { items, nextCursor } = await this.#filesService.list(req.user.id, req.valid.query);
    res.json({ data: { items: items.map(toPublicFile), nextCursor } });
  };

  browse = async (req, res) => {
    const result = await this.#filesService.browse(req.user.id, req.valid.query);
    res.json({ data: { ...result, items: result.items.map(toPublicFile) } });
  };

  get = async (req, res) => {
    const file = await this.#filesService.get(req.user.id, req.valid.params.id);
    res.json({ data: { file: toPublicFile(file) } });
  };

  /** Runs after Multer + DriveUploadStorage have already streamed the file into Drive. */
  upload = async (req, res) => {
    if (!req.file) {
      throw new BadRequestError('Attach a file in the "file" field', { code: 'FILE_REQUIRED' });
    }
    const file = req.file.storedFile;
    this.#audit(req, AuditAction.FILE_UPLOADED, file, { sizeBytes: file.sizeBytes });
    res.status(201).json({ data: { file: toPublicFile(file) } });
  };

  update = async (req, res) => {
    const file = await this.#fileOperations.update(
      req.user.id,
      req.valid.params.id,
      req.valid.body,
    );
    this.#audit(req, AuditAction.FILE_UPDATED, file, {
      renamed: req.valid.body.name !== undefined,
      moved: req.valid.body.parentId !== undefined,
    });
    res.json({ data: { file: toPublicFile(file) } });
  };

  trash = async (req, res) => {
    const file = await this.#fileOperations.trash(req.user.id, req.valid.params.id);
    this.#audit(req, AuditAction.FILE_TRASHED, file);
    res.json({ data: { file: toPublicFile(file) } });
  };

  restore = async (req, res) => {
    const file = await this.#fileOperations.restore(req.user.id, req.valid.params.id);
    this.#audit(req, AuditAction.FILE_RESTORED, file);
    res.json({ data: { file: toPublicFile(file) } });
  };

  remove = async (req, res) => {
    await this.#fileOperations.deletePermanently(req.user.id, req.valid.params.id);
    this.#activityLogger.record(req, AuditAction.FILE_DELETED, {
      targetType: 'file',
      targetId: req.valid.params.id,
    });
    res.status(204).end();
  };

  download = async (req, res) => {
    await this.#sendContent(req, res, 'download');
  };

  preview = async (req, res) => {
    await this.#sendContent(req, res, 'preview');
  };

  /**
   * Streams Google's response through to the browser: constant memory, and the download starts
   * immediately instead of after the whole file has reached our server.
   */
  async #sendContent(req, res, purpose) {
    const { stream, contentType, fileName } = await this.#fileOperations.openContent(
      req.user.id,
      req.valid.params.id,
      purpose,
    );
    if (purpose === 'download') {
      this.#activityLogger.record(req, AuditAction.FILE_DOWNLOADED, {
        targetType: 'file',
        targetId: req.valid.params.id,
      });
    }

    res.set({
      'Content-Type': contentType,
      // content-disposition encodes non-ASCII names (Thai!) per RFC 6266/5987 and strips anything
      // that could break out of the header (header injection).
      'Content-Disposition': contentDisposition(fileName, {
        type: purpose === 'preview' ? 'inline' : 'attachment',
      }),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (purpose === 'preview') res.set('Content-Security-Policy', PREVIEW_CSP);

    // If the client disconnects or Google fails mid-way, pipeline tears both streams down.
    await pipeline(stream, res);
  }

  /** Records a file action with ids and coarse facts only — never the file name (admin privacy). */
  #audit(req, action, file, metadata = {}) {
    this.#activityLogger.record(req, action, {
      targetType: 'file',
      targetId: file.id,
      metadata: { accountId: file.accountId, category: categorize(file.mimeType), ...metadata },
    });
  }
}
