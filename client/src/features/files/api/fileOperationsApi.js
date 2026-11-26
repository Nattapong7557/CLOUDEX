import { httpClient } from '../../../shared/api/httpClient.js';

const API_BASE = '/api/v1';
const unwrapFile = (res) => res.data.data.file;

/** Write operations on files. Every call returns the file as the server now sees it. */
export const fileOperationsApi = {
  /**
   * Uploads one file. Fields are appended BEFORE the file — the server streams the file straight
   * to Google and must already know where it goes.
   *
   * @param {{ accountId: string, parentId?: string, file: File }} input
   * @param {{ onProgress?: (fraction: number) => void, signal?: AbortSignal }} [options]
   */
  upload: ({ accountId, parentId, file }, { onProgress, signal } = {}) => {
    const form = new FormData();
    form.append('accountId', accountId);
    if (parentId) form.append('parentId', parentId);
    form.append('file', file, file.name);

    return httpClient
      .post('/files', form, {
        signal,
        timeout: 0, // large uploads legitimately take long — the user can cancel instead
        onUploadProgress: (event) => {
          if (onProgress && event.total) onProgress(event.loaded / event.total);
        },
      })
      .then(unwrapFile);
  },

  /** @param {string} fileId @param {{ name?: string, parentId?: string }} changes */
  update: (fileId, changes) => httpClient.patch(`/files/${fileId}`, changes).then(unwrapFile),

  trash: (fileId) => httpClient.post(`/files/${fileId}/trash`).then(unwrapFile),

  restore: (fileId) => httpClient.post(`/files/${fileId}/restore`).then(unwrapFile),

  remove: (fileId) => httpClient.delete(`/files/${fileId}`).then(() => undefined),

  downloadUrl: (fileId) => `${API_BASE}/files/${fileId}/download`,

  previewUrl: (fileId) => `${API_BASE}/files/${fileId}/preview`,
};

/**
 * Starts a browser download.
 *
 * The file is fetched by the BROWSER (a plain link), not by JavaScript — so even a multi-GB file
 * streams to disk without filling the page's memory. A plain link cannot refresh an expired
 * session by itself, so a cheap authenticated call runs first: if the 15-minute access token has
 * expired, the HTTP client renews it, and the download link then carries a valid cookie.
 */
export async function startDownload(fileId) {
  await httpClient.get('/auth/me');
  const link = document.createElement('a');
  link.href = fileOperationsApi.downloadUrl(fileId);
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
}
