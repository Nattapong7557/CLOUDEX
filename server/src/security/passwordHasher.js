import bcrypt from 'bcrypt';

/**
 * bcrypt only uses the first 72 BYTES of a password and silently ignores the rest.
 * A Thai character is 3 bytes in UTF-8, so this limit is reached sooner than it looks.
 * We reject longer input instead of letting two different passwords hash the same.
 */
export const BCRYPT_MAX_PASSWORD_BYTES = 72;

/**
 * Hashes and verifies passwords with bcrypt.
 *
 * Why bcrypt and not SHA-256? SHA-256 is designed to be FAST — an attacker with a leaked database
 * can try billions of guesses per second. bcrypt is deliberately SLOW (tunable via `cost`) and adds
 * a random salt per password, so identical passwords get different hashes and pre-computed
 * "rainbow tables" are useless.
 */
export class BcryptPasswordHasher {
  #cost;

  /** @param {{ cost?: number }} [options]  Each +1 doubles the work. 12 ≈ 200–300 ms per hash. */
  constructor({ cost = 12 } = {}) {
    this.#cost = cost;
  }

  /** @param {string} plainPassword */
  async hash(plainPassword) {
    assertWithinBcryptLimit(plainPassword);
    return bcrypt.hash(plainPassword, this.#cost);
  }

  /**
   * Constant-time comparison (built into bcrypt) — response time does not reveal how much matched.
   * @param {string} plainPassword
   * @param {string} passwordHash
   */
  async verify(plainPassword, passwordHash) {
    if (Buffer.byteLength(plainPassword, 'utf8') > BCRYPT_MAX_PASSWORD_BYTES) return false;
    return bcrypt.compare(plainPassword, passwordHash);
  }
}

function assertWithinBcryptLimit(plainPassword) {
  if (Buffer.byteLength(plainPassword, 'utf8') > BCRYPT_MAX_PASSWORD_BYTES) {
    throw new RangeError(`Password exceeds ${BCRYPT_MAX_PASSWORD_BYTES} bytes`);
  }
}
