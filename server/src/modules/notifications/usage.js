/**
 * Share of a quota in use, 0–100 (rounded down so "90%" really means at least 90%).
 * @returns {number | null} null when there is no limit to compare against
 */
export function usagePercent(usedBytes, limitBytes) {
  if (!limitBytes || usedBytes === null || usedBytes === undefined) return null;
  return Math.min(100, Math.floor((usedBytes / limitBytes) * 100));
}
