import { randomBytes } from 'node:crypto';

import { TokenCipher, TokenDecryptionError } from '../../src/security/tokenCipher.js';

describe('TokenCipher (AES-256-GCM)', () => {
  const cipher = new TokenCipher({ key: randomBytes(32) });
  const CONTEXT = 'google_accounts:user-1:sub-1:refresh_token';

  it('round-trips a value', () => {
    const encrypted = cipher.encrypt('1//0g-refresh-token', CONTEXT);
    expect(cipher.decrypt(encrypted, CONTEXT)).toBe('1//0g-refresh-token');
  });

  it('produces a versioned value that does not contain the plaintext', () => {
    const encrypted = cipher.encrypt('1//0g-refresh-token', CONTEXT);

    expect(encrypted).toMatch(/^v1\.[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(encrypted).not.toContain('refresh-token');
  });

  it('uses a fresh IV — the same plaintext never encrypts the same way twice', () => {
    expect(cipher.encrypt('same', CONTEXT)).not.toBe(cipher.encrypt('same', CONTEXT));
  });

  it('detects tampering with the ciphertext (authentication tag)', () => {
    const [version, iv, tag, data] = cipher.encrypt('secret-token', CONTEXT).split('.');
    const flipped = Buffer.from(data, 'base64url');
    flipped[0] ^= 0xff;

    expect(() =>
      cipher.decrypt([version, iv, tag, flipped.toString('base64url')].join('.'), CONTEXT),
    ).toThrow(TokenDecryptionError);
  });

  it('refuses to decrypt under a different context (value moved to another account)', () => {
    const encrypted = cipher.encrypt('secret-token', CONTEXT);

    expect(() => cipher.decrypt(encrypted, 'google_accounts:ATTACKER:sub-1:refresh_token')).toThrow(
      TokenDecryptionError,
    );
  });

  it('refuses to decrypt with a different key', () => {
    const encrypted = cipher.encrypt('secret-token', CONTEXT);
    const otherCipher = new TokenCipher({ key: randomBytes(32) });

    expect(() => otherCipher.decrypt(encrypted, CONTEXT)).toThrow(TokenDecryptionError);
  });

  it.each([['garbage'], ['v2.a.b.c'], [''], [null]])('rejects malformed input %p', (value) => {
    expect(() => cipher.decrypt(value, CONTEXT)).toThrow(TokenDecryptionError);
  });

  it('only accepts a 32-byte key', () => {
    expect(() => new TokenCipher({ key: randomBytes(16) })).toThrow(RangeError);
  });
});
