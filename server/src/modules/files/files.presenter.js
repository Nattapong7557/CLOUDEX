import { categorize } from './fileCategories.js';

const iso = (date) => (date ? date.toISOString() : null);

/** @param {import('./fileQueries.repository.js').FileRow} file */
export function toPublicFile(file) {
  return {
    id: file.id,
    googleFileId: file.googleFileId,
    account: { id: file.accountId, email: file.accountEmail },
    name: file.name,
    mimeType: file.mimeType,
    category: categorize(file.mimeType),
    isFolder: file.isFolder,
    sizeBytes: file.sizeBytes,
    trashed: file.trashed,
    createdTime: iso(file.createdTime),
    modifiedTime: iso(file.modifiedTime),
    webViewLink: file.webViewLink,
  };
}
