import { UserRole } from '../../modules/users/users.repository.js';

/**
 * Creates the first admin account if it does not exist yet.
 *
 * There is intentionally NO public way to become an admin: the first one comes from this seed
 * (credentials from the server's own .env), and later admins are promoted by an existing admin.
 *
 * Idempotent: an existing account is left untouched — its password is never overwritten.
 *
 * @param {object} deps
 * @param {import('../../modules/users/users.repository.js').UsersRepository} deps.usersRepository
 * @param {{ hash(plain: string): Promise<string> }} deps.passwordHasher
 * @param {{ email: string, password: string, displayName: string }} admin
 * @returns {Promise<{ created: boolean, email: string, role: string }>}
 */
export async function seedAdmin({ usersRepository, passwordHasher }, admin) {
  const existing = await usersRepository.findByEmail(admin.email);
  if (existing) {
    return { created: false, email: existing.email, role: existing.role };
  }

  const user = await usersRepository.create({
    email: admin.email,
    passwordHash: await passwordHasher.hash(admin.password),
    displayName: admin.displayName,
    role: UserRole.ADMIN,
  });
  return { created: true, email: user.email, role: user.role };
}
