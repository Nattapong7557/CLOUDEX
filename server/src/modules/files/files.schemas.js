import { z } from '../../docs/zod.js';
import { FILTERABLE_CATEGORIES, FileCategory } from './fileCategories.js';

const booleanQuery = z.enum(['true', 'false']).transform((value) => value === 'true');

const paginationFields = {
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z
    .string()
    .max(500)
    .optional()
    .openapi({ description: 'nextCursor from the previous page' }),
};

export const ListFilesQuerySchema = z
  .object({
    q: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .optional()
      .openapi({ description: 'Search in file names' }),
    accountId: z.uuid().optional(),
    type: z.enum(FILTERABLE_CATEGORIES).optional(),
    trashed: booleanQuery.default(false).openapi({ description: 'true = the Trash view' }),
    includeFolders: booleanQuery.default(true),
    modifiedFrom: z.iso.datetime({ offset: true }).optional(),
    modifiedTo: z.iso.datetime({ offset: true }).optional(),
    sort: z.enum(['modified', 'name']).default('modified'),
    ...paginationFields,
  })
  .strict();

export const BrowseQuerySchema = z
  .object({
    accountId: z.uuid(),
    folderId: z
      .string()
      .regex(/^[\w-]{1,200}$/)
      .optional()
      .openapi({ description: "Google folder id; omit for the top of the account's My Drive" }),
    ...paginationFields,
  })
  .strict();

export const FileIdParamsSchema = z.object({ id: z.uuid() });

export const PublicFileSchema = z
  .object({
    id: z.uuid(),
    googleFileId: z.string(),
    account: z.object({ id: z.uuid(), email: z.email() }),
    name: z.string(),
    mimeType: z.string(),
    category: z.enum(Object.values(FileCategory)),
    isFolder: z.boolean(),
    sizeBytes: z.number().nullable(),
    trashed: z.boolean(),
    createdTime: z.iso.datetime().nullable(),
    modifiedTime: z.iso.datetime().nullable(),
    webViewLink: z.url().nullable(),
  })
  .openapi('File');

export const FilePageResponseSchema = z.object({
  data: z.object({
    items: z.array(PublicFileSchema),
    nextCursor: z.string().nullable(),
  }),
});

export const BrowseResponseSchema = z.object({
  data: z.object({
    account: z.object({ id: z.uuid(), email: z.email() }),
    folder: z.object({ googleFileId: z.string(), name: z.string(), isRoot: z.boolean() }),
    breadcrumb: z.array(z.object({ googleFileId: z.string(), name: z.string() })),
    items: z.array(PublicFileSchema),
    nextCursor: z.string().nullable(),
  }),
});

export const FileResponseSchema = z.object({ data: z.object({ file: PublicFileSchema }) });

const googleFolderId = z
  .string()
  .regex(/^[\w-]{1,200}$/, 'Invalid folder id')
  .openapi({ description: 'Google folder id, or "root" for the top of My Drive' });

/**
 * A new name for a file. Drive accepts almost anything, but control characters (e.g. newlines)
 * break downloads' Content-Disposition headers and logs, so they are rejected.
 */
const fileName = z
  .string()
  .trim()
  .min(1, 'Name cannot be empty')
  .max(255)
  // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
  .refine((value) => !/[\u0000-\u001f\u007f]/.test(value), 'Name contains invalid characters');

/** Rename and/or move in one request — `PATCH` means "change only what is sent". */
export const UpdateFileBodySchema = z
  .object({
    name: fileName.optional(),
    parentId: googleFolderId.optional(),
  })
  .strict()
  .refine((body) => body.name !== undefined || body.parentId !== undefined, {
    message: 'Send a new name and/or parentId',
  })
  .openapi('UpdateFileRequest');

/** Text fields of the multipart upload form (they must come before the file part). */
export const UploadFieldsSchema = z.object({
  accountId: z.uuid(),
  parentId: googleFolderId.default('root'),
});

export const UploadFormSchema = z
  .object({
    accountId: z.uuid(),
    parentId: googleFolderId.optional(),
    file: z.string().openapi({ type: 'string', format: 'binary' }),
  })
  .openapi('UploadFileForm');
