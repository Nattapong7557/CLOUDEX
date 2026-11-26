import { httpClient } from '../../../shared/api/httpClient.js';

/**
 * @typedef {object} DriveFileItem
 * @property {string} id
 * @property {string} googleFileId
 * @property {{ id: string, email: string }} account
 * @property {string} name
 * @property {string} mimeType
 * @property {'folder'|'document'|'spreadsheet'|'presentation'|'pdf'|'image'|'video'|'audio'|'archive'|'other'} category
 * @property {boolean} isFolder
 * @property {number | null} sizeBytes
 * @property {boolean} trashed
 * @property {string | null} createdTime
 * @property {string | null} modifiedTime
 * @property {string | null} webViewLink
 *
 * @typedef {{ items: DriveFileItem[], nextCursor: string | null }} FilePage
 */

/** Drops empty values so URLs stay clean and the server never sees `q=` or `type=undefined`. */
const compact = (params) =>
  Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== null),
  );

export const filesApi = {
  /**
   * @param {{ q?: string, accountId?: string, type?: string, trashed?: boolean, includeFolders?: boolean, sort?: 'modified'|'name', limit?: number, cursor?: string }} params
   * @returns {Promise<FilePage>}
   */
  list: (params) =>
    httpClient.get('/files', { params: compact(params) }).then((res) => res.data.data),

  /**
   * @param {{ accountId: string, folderId?: string, cursor?: string, limit?: number }} params
   */
  browse: (params) =>
    httpClient.get('/files/browse', { params: compact(params) }).then((res) => res.data.data),
};
