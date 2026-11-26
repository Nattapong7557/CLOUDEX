import { z } from '../docs/zod.js';
import { BCRYPT_MAX_PASSWORD_BYTES } from './passwordHasher.js';

export const PASSWORD_MIN_LENGTH = 12;

/**
 * Password rules, following NIST SP 800-63B: LENGTH matters more than forced complexity
 * ("Tr0ub4dor&3" is weaker than "correct horse battery staple").
 *  - at least 12 characters
 *  - at most 72 bytes (bcrypt limit — see passwordHasher.js)
 *  - not only whitespace
 */
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .refine((value) => Buffer.byteLength(value, 'utf8') <= BCRYPT_MAX_PASSWORD_BYTES, {
    message: `Password must be at most ${BCRYPT_MAX_PASSWORD_BYTES} bytes`,
  })
  .refine((value) => value.trim().length > 0, { message: 'Password cannot be only whitespace' });
