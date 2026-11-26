import { passwordSchema } from '../../src/security/passwordPolicy.js';

describe('passwordSchema', () => {
  it.each([
    ['a long passphrase', 'correct horse battery staple'],
    ['exactly 12 characters', 'abcdefghijkl'],
    ['Thai within 72 bytes', 'รหัสผ่านยาวพอแล้ว'],
  ])('accepts %s', (_label, value) => {
    expect(passwordSchema.safeParse(value).success).toBe(true);
  });

  it.each([
    ['shorter than 12 characters', 'short-pass'],
    ['only whitespace', ' '.repeat(16)],
    ['over 72 bytes', 'ก'.repeat(25)],
    ['not a string', 123456789012],
  ])('rejects %s', (_label, value) => {
    expect(passwordSchema.safeParse(value).success).toBe(false);
  });
});
