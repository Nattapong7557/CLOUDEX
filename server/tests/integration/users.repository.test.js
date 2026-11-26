import { ConflictError } from '../../src/core/errors.js';
import { UsersRepository } from '../../src/modules/users/users.repository.js';
import { createTestDatabase, resetDatabase } from './support/testDatabase.js';

describe('UsersRepository', () => {
  const database = createTestDatabase();
  const repository = new UsersRepository({ database });

  beforeEach(() => resetDatabase(database));
  afterAll(() => database.close());

  const input = { email: 'Somchai@Example.com', passwordHash: 'hash-1', displayName: 'Somchai' };

  it('create() inserts a customer by default and returns a camelCase domain object', async () => {
    const user = await repository.create(input);

    expect(user).toMatchObject({
      email: 'Somchai@Example.com',
      passwordHash: 'hash-1',
      displayName: 'Somchai',
      role: 'customer',
      status: 'active',
      lastLoginAt: null,
    });
    expect(user.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(user.createdAt).toBeInstanceOf(Date);
  });

  it('create() throws ConflictError EMAIL_TAKEN for an email that differs only in case', async () => {
    await repository.create(input);

    const attempt = repository.create({ ...input, email: 'somchai@example.COM' });
    await expect(attempt).rejects.toBeInstanceOf(ConflictError);
    await expect(attempt).rejects.toMatchObject({ code: 'EMAIL_TAKEN', statusCode: 409 });
  });

  it('findByEmail() matches case-insensitively', async () => {
    const created = await repository.create(input);

    const found = await repository.findByEmail('SOMCHAI@example.com');
    expect(found?.id).toBe(created.id);
  });

  it('findByEmail() / findById() return null when nothing matches', async () => {
    expect(await repository.findByEmail('nobody@example.com')).toBeNull();
    expect(await repository.findById('00000000-0000-0000-0000-000000000000')).toBeNull();
  });

  it('participates in a caller-owned transaction via the executor argument', async () => {
    await expect(
      database.transaction(async (tx) => {
        await repository.create(input, tx);
        throw new Error('abort');
      }),
    ).rejects.toThrow('abort');

    expect(await repository.findByEmail(input.email)).toBeNull();
  });
});
