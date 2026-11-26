import { resolvePostLoginPath } from './safeRedirect.js';

describe('resolvePostLoginPath (open-redirect guard)', () => {
  it.each([
    ['/files?q=report', '/files?q=report'],
    ['/', '/'],
  ])('keeps the in-app path %s', (input, expected) => {
    expect(resolvePostLoginPath(input)).toBe(expected);
  });

  it.each([
    ['an absolute URL', 'https://evil.example/phish'],
    ['a protocol-relative URL', '//evil.example'],
    ['a javascript: URL', 'javascript:alert(1)'],
    ['nothing', undefined],
    ['a non-string', { pathname: '/x' }],
  ])('falls back to / for %s', (_label, input) => {
    expect(resolvePostLoginPath(input)).toBe('/');
  });
});
