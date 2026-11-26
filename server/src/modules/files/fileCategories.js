/**
 * Groups hundreds of MIME types into the few categories people think in ("spreadsheet", "image"…).
 * One definition drives BOTH the SQL filter and the category shown in the UI, so they can never
 * disagree about what counts as, say, a spreadsheet.
 */
export const FileCategory = Object.freeze({
  FOLDER: 'folder',
  DOCUMENT: 'document',
  SPREADSHEET: 'spreadsheet',
  PRESENTATION: 'presentation',
  PDF: 'pdf',
  IMAGE: 'image',
  VIDEO: 'video',
  AUDIO: 'audio',
  ARCHIVE: 'archive',
  OTHER: 'other',
});

const EXACT_TYPES = {
  [FileCategory.FOLDER]: ['application/vnd.google-apps.folder'],
  [FileCategory.DOCUMENT]: [
    'application/vnd.google-apps.document',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.oasis.opendocument.text',
    'application/rtf',
    'text/plain',
  ],
  [FileCategory.SPREADSHEET]: [
    'application/vnd.google-apps.spreadsheet',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.oasis.opendocument.spreadsheet',
    'text/csv',
  ],
  [FileCategory.PRESENTATION]: [
    'application/vnd.google-apps.presentation',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.presentation',
  ],
  [FileCategory.PDF]: ['application/pdf'],
  [FileCategory.ARCHIVE]: [
    'application/zip',
    'application/x-zip-compressed',
    'application/x-7z-compressed',
    'application/x-rar-compressed',
    'application/vnd.rar',
    'application/gzip',
    'application/x-tar',
  ],
};

const PREFIX_TYPES = {
  [FileCategory.IMAGE]: 'image/',
  [FileCategory.VIDEO]: 'video/',
  [FileCategory.AUDIO]: 'audio/',
};

/** Categories a user can filter by ("other" is a catch-all, not a useful filter). */
export const FILTERABLE_CATEGORIES = Object.freeze(
  Object.values(FileCategory).filter((category) => category !== FileCategory.OTHER),
);

/** @param {string} mimeType @returns {string} */
export function categorize(mimeType) {
  for (const [category, types] of Object.entries(EXACT_TYPES)) {
    if (types.includes(mimeType)) return category;
  }
  for (const [category, prefix] of Object.entries(PREFIX_TYPES)) {
    if (mimeType.startsWith(prefix)) return category;
  }
  return FileCategory.OTHER;
}

/**
 * SQL condition selecting one category, using bind parameters (never string-concatenated values).
 * @param {string} category  one of FILTERABLE_CATEGORIES
 * @param {(value: unknown) => string} bind  adds a value and returns its placeholder, e.g. "$4"
 */
export function categorySqlCondition(category, bind) {
  if (EXACT_TYPES[category]) return `f.mime_type = ANY(${bind(EXACT_TYPES[category])}::text[])`;
  if (PREFIX_TYPES[category]) return `f.mime_type LIKE ${bind(`${PREFIX_TYPES[category]}%`)}`;
  throw new RangeError(`Unknown file category: ${category}`);
}
