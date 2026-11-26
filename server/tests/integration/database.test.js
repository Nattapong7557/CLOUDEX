import { createTestDatabase, resetDatabase } from './support/testDatabase.js';

const insertUser = (executor, email) =>
  executor.query(
    `INSERT INTO users (email, password_hash, display_name) VALUES ($1, 'hash', 'Tx Test')`,
    [email],
  );

const countUsers = async (database) =>
  (await database.query('SELECT count(*)::int AS n FROM users')).rows[0].n;

describe('Database', () => {
  const database = createTestDatabase();

  beforeEach(() => resetDatabase(database));
  afterAll(() => database.close());

  it('ping() succeeds against a live database', async () => {
    await expect(database.ping()).resolves.toBeUndefined();
  });

  it('transaction() commits every statement when the work succeeds', async () => {
    const result = await database.transaction(async (tx) => {
      await insertUser(tx, 'a@example.com');
      await insertUser(tx, 'b@example.com');
      return 'done';
    });

    expect(result).toBe('done');
    expect(await countUsers(database)).toBe(2);
  });

  it('transaction() rolls back EVERYTHING when any statement fails', async () => {
    await expect(
      database.transaction(async (tx) => {
        await insertUser(tx, 'a@example.com');
        await insertUser(tx, 'a@example.com'); // duplicate → unique violation
      }),
    ).rejects.toMatchObject({ code: '23505' });

    expect(await countUsers(database)).toBe(0);
  });

  it('transaction() rolls back when application code throws', async () => {
    await expect(
      database.transaction(async (tx) => {
        await insertUser(tx, 'a@example.com');
        throw new Error('business rule failed');
      }),
    ).rejects.toThrow('business rule failed');

    expect(await countUsers(database)).toBe(0);
  });

  it('parameterized queries treat malicious input as plain data (SQL injection)', async () => {
    const payload = "x@example.com'); DROP TABLE users; --";
    await insertUser(database, payload);

    const { rows } = await database.query('SELECT email FROM users');
    expect(rows).toEqual([{ email: payload }]);
  });
});
