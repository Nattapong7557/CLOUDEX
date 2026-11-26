import { ValidationError } from '../../core/errors.js';

/**
 * Keyset ("cursor") pagination.
 *
 * OFFSET pagination (`LIMIT 50 OFFSET 5000`) makes the database read and throw away 5000 rows, and
 * shows duplicates/skips when files change between pages. Keyset pagination instead remembers the
 * sort values of the LAST row on the page and asks for "rows after these values" — constant speed
 * on any page, and stable while data changes.
 *
 * The cursor sent to clients is opaque (base64url JSON) so they cannot depend on its format.
 */

export function invalidCursorError() {
  return new ValidationError(
    [{ location: 'query', path: 'cursor', message: 'Invalid or expired cursor' }],
    'Invalid pagination cursor',
  );
}

/**
 * @param {string} sort  Name of the sort it belongs to — a cursor from another sort is rejected.
 * @param {unknown[]} values  Sort-key values of the last row.
 */
export function encodeCursor(sort, values) {
  return Buffer.from(JSON.stringify({ s: sort, v: values })).toString('base64url');
}

/**
 * @param {string | undefined} cursor
 * @param {string} sort
 * @param {number} keyCount
 * @returns {unknown[] | null}
 * @throws {ValidationError} for a malformed or foreign cursor
 */
export function decodeCursor(cursor, sort, keyCount) {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    const valid =
      parsed?.s === sort &&
      Array.isArray(parsed.v) &&
      parsed.v.length === keyCount &&
      parsed.v.every((value) => ['string', 'number', 'boolean'].includes(typeof value));
    if (valid) return parsed.v;
  } catch {
    // fall through to the error below
  }
  throw invalidCursorError();
}
