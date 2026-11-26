import { useEffect, useState } from 'react';

/**
 * Returns `value` only after it stopped changing for `delayMs`. Used for search-as-you-type:
 * one request after the user pauses, instead of one request per keystroke.
 */
export function useDebouncedValue(value, delayMs = 300) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}
