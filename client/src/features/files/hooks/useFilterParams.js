import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';

/**
 * Reads and writes list filters in the URL query string (`/files?q=budget&type=pdf`).
 * The URL becomes the single source of truth: reload keeps the filters, Back undoes the last one,
 * and a filtered view can be bookmarked or shared.
 *
 * @param {string[]} keys  Which query parameters belong to this page (a module-level constant).
 */
export function useFilterParams(keys) {
  const [searchParams, setSearchParams] = useSearchParams();

  const values = useMemo(
    () => Object.fromEntries(keys.map((key) => [key, searchParams.get(key) ?? undefined])),
    [keys, searchParams],
  );

  const update = useCallback(
    (patch) =>
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(patch)) {
            if (value === undefined || value === '') next.delete(key);
            else next.set(key, value);
          }
          return next;
        },
        { replace: true },
      ),
    [setSearchParams],
  );

  return [values, update];
}
