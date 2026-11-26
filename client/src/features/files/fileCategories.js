/** Display data for each file category the API returns. */
export const CATEGORY_META = {
  folder: { label: 'โฟลเดอร์', badge: null },
  document: { label: 'เอกสาร', badge: 'DOC' },
  spreadsheet: { label: 'สเปรดชีต', badge: 'XLS' },
  presentation: { label: 'งานนำเสนอ', badge: 'PPT' },
  pdf: { label: 'PDF', badge: 'PDF' },
  image: { label: 'รูปภาพ', badge: 'IMG' },
  video: { label: 'วิดีโอ', badge: 'VID' },
  audio: { label: 'เสียง', badge: 'AUD' },
  archive: { label: 'ไฟล์บีบอัด', badge: 'ZIP' },
  other: { label: 'อื่น ๆ', badge: 'FILE' },
};

/** Options for the "type" filter, in a sensible order. */
export const TYPE_FILTER_OPTIONS = [
  'folder',
  'document',
  'spreadsheet',
  'presentation',
  'pdf',
  'image',
  'video',
  'audio',
  'archive',
].map((value) => ({ value, label: CATEGORY_META[value].label }));
