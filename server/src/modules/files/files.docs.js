import { errorResponse } from '../../docs/schemas.js';
import {
  BrowseQuerySchema,
  BrowseResponseSchema,
  FileIdParamsSchema,
  FilePageResponseSchema,
  FileResponseSchema,
  ListFilesQuerySchema,
  UpdateFileBodySchema,
  UploadFormSchema,
} from './files.schemas.js';

const json = (description, schema) => ({
  description,
  content: { 'application/json': { schema } },
});

const withId = { params: FileIdParamsSchema };
const sec = [{ cookieAuth: [] }];
const fileResponse = (description) => json(description, FileResponseSchema);

/** @param {import('@asteasolutions/zod-to-openapi').OpenAPIRegistry} registry */
export function registerFilesDocs(registry) {
  registerOperationDocs(registry);
  registry.registerPath({
    method: 'get',
    path: '/files',
    tags: ['Files'],
    summary: 'Files from ALL linked Google Drives in one list (search, filter, paginate)',
    description:
      'Recent files: `sort=modified&includeFolders=false`. Trash: `trashed=true`. Pass `nextCursor` back as `cursor` for the next page.',
    security: [{ cookieAuth: [] }],
    request: { query: ListFilesQuerySchema },
    responses: {
      200: json('A page of files', FilePageResponseSchema),
      400: errorResponse('Invalid filter or cursor'),
      401: errorResponse('Not logged in'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/files/browse',
    tags: ['Files'],
    summary: 'Browse one folder of one linked account, with its breadcrumb',
    security: [{ cookieAuth: [] }],
    request: { query: BrowseQuerySchema },
    responses: {
      200: json('Folder contents — folders first, then by name', BrowseResponseSchema),
      401: errorResponse('Not logged in'),
      404: errorResponse('Unknown account/folder, or NOT_SYNCED_YET'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/files/{id}',
    tags: ['Files'],
    summary: 'One file',
    security: [{ cookieAuth: [] }],
    request: { params: FileIdParamsSchema },
    responses: {
      200: json('The file', FileResponseSchema),
      401: errorResponse('Not logged in'),
      404: errorResponse("No such file among the user's accounts"),
    },
  });
}

/** Upload, download, preview, rename/move, trash, restore, delete. */
function registerOperationDocs(registry) {
  registry.registerPath({
    method: 'post',
    path: '/files',
    tags: ['Files'],
    summary: 'Upload a file into a linked Google Drive (streamed, never stored on the server)',
    description:
      'multipart/form-data. Send `accountId` and optional `parentId` BEFORE the `file` part. Max size: UPLOAD_MAX_MB.',
    security: sec,
    request: { body: { content: { 'multipart/form-data': { schema: UploadFormSchema } } } },
    responses: {
      201: fileResponse('Uploaded'),
      400: errorResponse('Missing/invalid fields or FILE_REQUIRED'),
      404: errorResponse('Unknown account or FOLDER_NOT_FOUND'),
      409: errorResponse('DRIVE_STORAGE_FULL | GOOGLE_REAUTH_REQUIRED | NOT_SYNCED_YET'),
      413: errorResponse('File too large'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/files/{id}/download',
    tags: ['Files'],
    summary: 'Download a file (Google Docs/Sheets/Slides are exported as .docx/.xlsx/.pptx)',
    security: sec,
    request: withId,
    responses: {
      200: { description: 'File bytes with Content-Disposition: attachment' },
      404: errorResponse('Not found / FILE_GONE'),
      409: errorResponse('NOT_DOWNLOADABLE | FOLDER_NOT_DOWNLOADABLE'),
    },
  });

  registry.registerPath({
    method: 'get',
    path: '/files/{id}/preview',
    tags: ['Files'],
    summary: 'Show an image or PDF inline (other types: open in Google instead)',
    security: sec,
    request: withId,
    responses: {
      200: { description: 'Inline content with a locked-down Content-Security-Policy' },
      404: errorResponse('Not found'),
      415: errorResponse('PREVIEW_NOT_SUPPORTED'),
    },
  });

  registry.registerPath({
    method: 'patch',
    path: '/files/{id}',
    tags: ['Files'],
    summary: 'Rename and/or move a file within its Google account (one atomic Drive call)',
    security: sec,
    request: {
      ...withId,
      body: { content: { 'application/json': { schema: UpdateFileBodySchema } } },
    },
    responses: {
      200: fileResponse('Updated'),
      400: errorResponse('Invalid name, or INVALID_MOVE_TARGET (folder into itself)'),
      404: errorResponse('File or FOLDER_NOT_FOUND'),
      409: errorResponse('FILE_IN_TRASH'),
    },
  });

  for (const [action, summary] of [
    ['trash', 'Move to the Google Drive trash'],
    ['restore', 'Restore from the trash'],
  ]) {
    registry.registerPath({
      method: 'post',
      path: `/files/{id}/${action}`,
      tags: ['Files'],
      summary,
      security: sec,
      request: withId,
      responses: { 200: fileResponse('Updated'), 404: errorResponse('Not found') },
    });
  }

  registry.registerPath({
    method: 'delete',
    path: '/files/{id}',
    tags: ['Files'],
    summary: 'Delete permanently — only for files already in the trash',
    security: sec,
    request: withId,
    responses: {
      204: { description: 'Deleted forever' },
      404: errorResponse('Not found'),
      409: errorResponse('FILE_NOT_IN_TRASH'),
    },
  });
}
