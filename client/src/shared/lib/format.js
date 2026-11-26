const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];

/**
 * Human-readable size: 1536 → "1.5 KB". Uses 1024-based units, matching Google Drive's display.
 * @param {number | null | undefined} bytes
 */
export function formatBytes(bytes) {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;

  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1);
  const value = bytes / 1024 ** exponent;
  const rounded = value >= 100 ? Math.round(value) : Math.round(value * 10) / 10;
  return `${rounded} ${BYTE_UNITS[exponent]}`;
}

/**
 * Share of quota used, 0–100. `null` when the limit is unknown or unlimited.
 * @param {number | null} used
 * @param {number | null} limit
 */
export function usagePercent(used, limit) {
  if (!limit || used === null || used === undefined) return null;
  return Math.min(100, Math.round((used / limit) * 100));
}

const dateFormatter = new Intl.DateTimeFormat('th-TH', { dateStyle: 'medium' });
const dateTimeFormatter = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** @param {string | null | undefined} iso */
export function formatDate(iso) {
  return iso ? dateFormatter.format(new Date(iso)) : '—';
}

/** @param {string | null | undefined} iso */
export function formatDateTime(iso) {
  return iso ? dateTimeFormatter.format(new Date(iso)) : '—';
}

const relativeFormatter = new Intl.RelativeTimeFormat('th-TH', { numeric: 'auto' });
const RELATIVE_STEPS = [
  ['year', 365 * 24 * 3600],
  ['month', 30 * 24 * 3600],
  ['day', 24 * 3600],
  ['hour', 3600],
  ['minute', 60],
];

/**
 * "2 นาทีที่แล้ว", "เมื่อวาน" … — easier to read than a timestamp for recent events.
 * @param {string | null | undefined} iso
 * @param {Date} [now]
 */
export function formatRelativeTime(iso, now = new Date()) {
  if (!iso) return '—';
  const seconds = Math.round((new Date(iso).getTime() - now.getTime()) / 1000);
  if (Math.abs(seconds) < 60) return 'เมื่อสักครู่';
  for (const [unit, size] of RELATIVE_STEPS) {
    if (Math.abs(seconds) >= size) {
      return relativeFormatter.format(Math.round(seconds / size), unit);
    }
  }
  return 'เมื่อสักครู่';
}
