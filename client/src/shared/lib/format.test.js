import { formatBytes, usagePercent } from './format.js';

describe('formatBytes', () => {
  it.each([
    [0, '0 B'],
    [512, '512 B'],
    [1536, '1.5 KB'],
    [5 * 1024 ** 3, '5 GB'],
    [11.24 * 1024 ** 3, '11.2 GB'],
    [150 * 1024 ** 2, '150 MB'],
    [2 * 1024 ** 4, '2 TB'],
  ])('%d bytes → %s', (bytes, expected) => {
    expect(formatBytes(bytes)).toBe(expected);
  });

  it('shows a dash for unknown sizes', () => {
    expect(formatBytes(null)).toBe('—');
    expect(formatBytes(undefined)).toBe('—');
  });
});

describe('usagePercent', () => {
  it('rounds to a whole percent', () => {
    expect(usagePercent(5, 15)).toBe(33);
  });

  it('caps at 100 (Google can briefly report usage above the limit)', () => {
    expect(usagePercent(20, 15)).toBe(100);
  });

  it('returns null for unlimited or unknown quota', () => {
    expect(usagePercent(5, null)).toBeNull();
    expect(usagePercent(null, 15)).toBeNull();
  });
});
