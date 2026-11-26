import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const KEY_BYTES = 32; // 256-bit key
const IV_BYTES = 12; // 96-bit nonce — the size GCM is designed for
const AUTH_TAG_BYTES = 16;
const FORMAT_VERSION = 'v1';

export class TokenDecryptionError extends Error {
  constructor() {
    super('Encrypted value could not be decrypted (wrong key, wrong context, or tampered data)');
    this.name = 'TokenDecryptionError';
  }
}

/**
 * Encrypts secrets at rest (Google OAuth tokens) with AES-256-GCM.
 *
 * Why GCM: it is *authenticated* encryption. Besides hiding the data, it adds a 16-byte tag that
 * proves the ciphertext was produced with our key and never modified. Decrypting tampered data
 * fails loudly instead of returning garbage.
 *
 * Each value also gets:
 *  - a fresh random IV, so encrypting the same token twice yields different ciphertexts;
 *  - a "context" bound in as Additional Authenticated Data (AAD). A ciphertext encrypted for
 *    `google_accounts.refresh_token:<accountId>` cannot be copied into another row or column and
 *    still decrypt — an attacker with DB write access cannot swap tokens between accounts.
 *
 * Stored format: `v1.<iv>.<authTag>.<ciphertext>` (base64url parts). The version prefix allows a
 * future algorithm or key change without guessing what old values are.
 */
export class TokenCipher {
  #key;

  /** @param {{ key: Buffer }} options  Exactly 32 random bytes. */
  constructor({ key }) {
    if (!Buffer.isBuffer(key) || key.length !== KEY_BYTES) {
      throw new RangeError(`TokenCipher key must be exactly ${KEY_BYTES} bytes`);
    }
    this.#key = key;
  }

  /**
   * @param {string} plaintext
   * @param {string} context  What this value is and who it belongs to (bound via AAD).
   * @returns {string}
   */
  encrypt(plaintext, context) {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.#key, iv, { authTagLength: AUTH_TAG_BYTES });
    cipher.setAAD(Buffer.from(context, 'utf8'));
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();

    return [FORMAT_VERSION, iv, tag, ciphertext]
      .map((part) => (typeof part === 'string' ? part : part.toString('base64url')))
      .join('.');
  }

  /**
   * @param {string} encrypted
   * @param {string} context  Must equal the context used to encrypt.
   * @returns {string}
   * @throws {TokenDecryptionError}
   */
  decrypt(encrypted, context) {
    const parts = typeof encrypted === 'string' ? encrypted.split('.') : [];
    if (parts.length !== 4 || parts[0] !== FORMAT_VERSION) throw new TokenDecryptionError();

    const [, iv, tag, ciphertext] = parts.map((part) => Buffer.from(part, 'base64url'));
    try {
      const decipher = createDecipheriv(ALGORITHM, this.#key, iv, {
        authTagLength: AUTH_TAG_BYTES,
      });
      decipher.setAAD(Buffer.from(context, 'utf8'));
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    } catch {
      throw new TokenDecryptionError();
    }
  }
}
