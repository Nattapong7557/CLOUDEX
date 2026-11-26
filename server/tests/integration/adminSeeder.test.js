import { seedAdmin } from '../../src/db/seeds/adminSeeder.js';
import { UsersRepository } from '../../src/modules/users/users.repository.js';
import { BcryptPasswordHasher } from '../../src/security/passwordHasher.js';
import { createTestDatabase, resetDatabase } from './support/testDatabase.js';

describe('seedAdmin', () => {
  const database = createTestDatabase();
  const usersRepository = new UsersRepository({ database });
  const passwordHasher = new BcryptPasswordHasher({ cost: 4 }); // low cost keeps tests fast
  const deps = { usersRepository, passwordHasher };
  const admin = {
    email: 'admin@cloudex.local',
    password: 'first-admin-password',
    displayName: 'Admin',
  };

  beforeEach(() => resetDatabase(database));
  afterAll(() => database.close());

  it('creates an admin whose password is stored only as a bcrypt hash', async () => {
    const result = await seedAdmin(deps, admin);

    expect(result).toEqual({ created: true, email: admin.email, role: 'admin' });
    const stored = await usersRepository.findByEmail(admin.email);
    expect(stored.role).toBe('admin');
    expect(stored.passwordHash).not.toContain(admin.password);
    expect(stored.passwordHash).toMatch(/^\$2b\$/);
    expect(await passwordHasher.verify(admin.password, stored.passwordHash)).toBe(true);
  });

  it('is idempotent and never overwrites an existing password', async () => {
    await seedAdmin(deps, admin);
    const before = await usersRepository.findByEmail(admin.email);

    const result = await seedAdmin(deps, { ...admin, password: 'a-completely-new-password' });

    expect(result.created).toBe(false);
    const after = await usersRepository.findByEmail(admin.email);
    expect(after.passwordHash).toBe(before.passwordHash);
    const { rows } = await database.query('SELECT count(*)::int AS n FROM users');
    expect(rows[0].n).toBe(1);
  });
});
