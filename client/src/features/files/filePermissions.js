/**
 * Which actions make sense for a file. The SERVER enforces the real rules; this only avoids
 * offering buttons that would certainly fail.
 */
const PREVIEWABLE = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
]);
const EXPORTABLE_GOOGLE_TYPES = new Set([
  'application/vnd.google-apps.document',
  'application/vnd.google-apps.spreadsheet',
  'application/vnd.google-apps.presentation',
  'application/vnd.google-apps.drawing',
]);

/** Thai label for each action. */
export const ACTION_LABELS = {
  openInGoogle: 'เปิดใน Google',
  preview: 'ดูตัวอย่าง',
  download: 'ดาวน์โหลด',
  rename: 'เปลี่ยนชื่อ',
  move: 'ย้าย',
  trash: 'ย้ายไปถังขยะ',
  restore: 'กู้คืน',
  deleteForever: 'ลบถาวร',
};

/** @param {import('./api/filesApi.js').DriveFileItem} file */
export function availableActions(file) {
  if (file.trashed) return ['restore', 'deleteForever'];

  const actions = [];
  if (file.webViewLink) actions.push('openInGoogle');
  if (PREVIEWABLE.has(file.mimeType)) actions.push('preview');
  if (isDownloadable(file)) actions.push('download');
  actions.push('rename', 'move', 'trash');
  return actions;
}

function isDownloadable(file) {
  if (file.isFolder) return false;
  if (file.mimeType.startsWith('application/vnd.google-apps.')) {
    return EXPORTABLE_GOOGLE_TYPES.has(file.mimeType);
  }
  return true;
}
