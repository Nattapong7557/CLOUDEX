import { createHash, randomBytes } from 'node:crypto';

const TOKEN_BYTES = 32; // 256 bits of randomness

/**
 * Generates an unguessable random token (used for refresh tokens and OAuth state).
 * "Opaque" = it carries no information; it is only a lookup key.
 */
export function generateOpaqueToken() {
  return randomBytes(TOKEN_BYTES).toString('base64url');
}

/**
 * Hashes an opaque token for storage, so a leaked database does not leak usable tokens.
 *
 * Why plain SHA-256 is fine here but NOT for passwords: these tokens have 256 bits of randomness,
 * so brute-forcing a hash is impossible no matter how fast the hash function is. Passwords are
 * short and human-chosen, which is why they need a deliberately slow hash (bcrypt).
 *
 * @param {string} token
 */
export function hashOpaqueToken(token) {
  return createHash('sha256').update(token).digest('hex');
}
