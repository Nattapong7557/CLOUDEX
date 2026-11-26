import { BcryptPasswordHasher } from '../../src/security/passwordHasher.js';

describe('BcryptPasswordHasher', () => {
  const hasher = new BcryptPasswordHasher({ cost: 4 });

  it('never returns the plain password and salts every hash differently', async () => {
    const first = await hasher.hash('correct horse battery staple');
    const second = await hasher.hash('correct horse battery staple');

    expect(first).not.toContain('correct horse');
    expect(first).not.toBe(second); // random salt
  });

  it('verify() accepts the right password and rejects a wrong one', async () => {
    const hash = await hasher.hash('correct horse battery staple');

    expect(await hasher.verify('correct horse battery staple', hash)).toBe(true);
    expect(await hasher.verify('correct horse battery stapler', hash)).toBe(false);
  });

  it('rejects passwords over 72 bytes instead of silently truncating them', async () => {
    const thai = 'ก'.repeat(25); // 25 chars × 3 bytes = 75 bytes

    await expect(hasher.hash(thai)).rejects.toThrow(RangeError);
  });

  it('verify() returns false for over-long input rather than comparing a truncated value', async () => {
    const hash = await hasher.hash('a'.repeat(72));

    expect(await hasher.verify(`${'a'.repeat(72)}extra`, hash)).toBe(false);
  });
});
