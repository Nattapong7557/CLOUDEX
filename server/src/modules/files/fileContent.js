/**
 * What can be downloaded or previewed, and how.
 *
 * Google Docs/Sheets/Slides/Drawings are not files — Google stores them in its own format and
 * converts ("exports") them on request. The Office formats below are chosen so users get files they
 * can open anywhere (design decision D3: Excel/PowerPoint compatibility).
 */
const GOOGLE_EXPORTS = {
  'application/vnd.google-apps.document': {
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: '.docx',
  },
  'application/vnd.google-apps.spreadsheet': {
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    extension: '.xlsx',
  },
  'application/vnd.google-apps.presentation': {
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    extension: '.pptx',
  },
  'application/vnd.google-apps.drawing': { mimeType: 'image/png', extension: '.png' },
};

const GOOGLE_NATIVE_PREFIX = 'application/vnd.google-apps.';

/**
 * Types that may be shown INLINE (inside CLOUDEX). This is an allow-list on purpose: serving user
 * content from our own origin is dangerous — an uploaded .html or .svg could run JavaScript as if it
 * were CLOUDEX and steal the session. Raster images and PDFs cannot.
 */
const PREVIEWABLE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
]);

/**
 * @param {{ mimeType: string, name: string, isFolder: boolean }} file
 * @returns {{ kind: 'binary' } | { kind: 'export', mimeType: string, fileName: string } | { kind: 'unsupported' }}
 */
export function downloadPlan(file) {
  if (file.isFolder) return { kind: 'unsupported' };
  const exportFormat = GOOGLE_EXPORTS[file.mimeType];
  if (exportFormat) {
    return {
      kind: 'export',
      mimeType: exportFormat.mimeType,
      fileName: withExtension(file.name, exportFormat.extension),
    };
  }
  // Forms, Sites, Maps… exist only inside Google and cannot be exported as a file.
  if (file.mimeType.startsWith(GOOGLE_NATIVE_PREFIX)) return { kind: 'unsupported' };
  return { kind: 'binary' };
}

export function isPreviewable(mimeType) {
  return PREVIEWABLE_TYPES.has(mimeType);
}

function withExtension(name, extension) {
  return name.toLowerCase().endsWith(extension) ? name : `${name}${extension}`;
}
