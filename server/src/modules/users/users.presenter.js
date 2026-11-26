import { z } from '../../docs/zod.js';

/**
 * The ONLY shape of a user that ever leaves the API. Explicitly listing fields (an allow-list)
 * guarantees that `passwordHash` or any future internal column can never leak by accident.
 */
export const PublicUserSchema = z
  .object({
    id: z.uuid(),
    email: z.email(),
    displayName: z.string(),
    role: z.enum(['customer', 'admin']),
    status: z.enum(['active', 'suspended']),
    lastLoginAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .openapi('User');

/** @param {import('./users.repository.js').User} user */
export function toPublicUser(user) {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    status: user.status,
    lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    createdAt: user.createdAt.toISOString(),
  };
}
