import { Router } from 'express';
import multer from 'multer';

import { AppError, BadRequestError, PayloadTooLargeError } from '../../core/errors.js';
import { createRateLimiter } from '../../middlewares/rateLimiter.js';
import { validate } from '../../middlewares/validate.js';
import {
  BrowseQuerySchema,
  FileIdParamsSchema,
  ListFilesQuerySchema,
  UpdateFileBodySchema,
} from './files.schemas.js';

/**
 * @param {object} deps
 * @param {import('./files.controller.js').FilesController} deps.controller
 * @param {import('express').RequestHandler} deps.authenticate
 * @param {import('./driveUploadStorage.js').DriveUploadStorage} deps.uploadStorage
 * @param {number} deps.maxUploadBytes
 * @param {boolean} deps.rateLimitEnabled
 */
export function createFilesRouter({
  controller,
  authenticate,
  uploadStorage,
  maxUploadBytes,
  rateLimitEnabled,
}) {
  const router = Router();
  router.use(authenticate);

  const withId = validate({ params: FileIdParamsSchema });
  const writeLimiter = createRateLimiter({
    enabled: rateLimitEnabled,
    windowMs: 60 * 1000,
    limit: 60,
  });

  // Reads
  router.get('/', validate({ query: ListFilesQuerySchema }), controller.list);
  // Declared before '/:id' so "browse" is never mistaken for a file id.
  router.get('/browse', validate({ query: BrowseQuerySchema }), controller.browse);
  router.get('/:id', withId, controller.get);
  router.get('/:id/download', withId, controller.download);
  router.get('/:id/preview', withId, controller.preview);

  // Writes
  const upload = multer({
    storage: uploadStorage,
    // Busboy decodes header parameters as latin1 by default, which garbles Thai file names.
    defParamCharset: 'utf8',
    limits: {
      fileSize: maxUploadBytes,
      files: 1,
      fields: 5,
      fieldSize: 1024, // form fields here are ids — nothing large
      parts: 8,
    },
  }).single('file');
  router.post('/', writeLimiter, upload, controller.upload, multerErrorTranslator);

  router.patch(
    '/:id',
    writeLimiter,
    withId,
    validate({ body: UpdateFileBodySchema }),
    controller.update,
  );
  router.post('/:id/trash', writeLimiter, withId, controller.trash);
  router.post('/:id/restore', writeLimiter, withId, controller.restore);
  router.delete('/:id', writeLimiter, withId, controller.remove);

  return router;
}

/** Turns Multer's own errors into the API's standard error responses. */
function multerErrorTranslator(err, _req, _res, next) {
  if (err instanceof AppError || !(err instanceof multer.MulterError)) return next(err);
  if (err.code === 'LIMIT_FILE_SIZE') return next(new PayloadTooLargeError('File is too large'));
  return next(new BadRequestError('Invalid upload form', { code: 'INVALID_UPLOAD' }));
}
