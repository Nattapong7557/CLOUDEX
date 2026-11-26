import { jest } from '@jest/globals';
import pino from 'pino';

import { AdminService } from '../../src/modules/admin/admin.service.js';

/**
 * The "last admin" guard cannot be reached through the HTTP API with a single request (the acting
 * admin is always another active admin). It exists for the RACE where two admins demote each other
 * at the same moment: after the first change commits, the second one must see "nobody left".
 * That moment is reproduced here directly.
 */
function setup({ otherActiveAdmins }) {
  const tx = { query: jest.fn().mockResolvedValue({ rows: [] }) };
  const adminRepository = {
    findUser: jest.fn().mockResolvedValue({ id: 'target', role: 'admin', status: 'active' }),
    countOtherActiveAdmins: jest.fn().mockResolvedValue(otherActiveAdmins),
    updateUser: jest.fn().mockResolvedValue(true),
    deleteUser: jest.fn().mockResolvedValue(undefined),
    driveAccountsOf: jest.fn().mockResolvedValue([]),
  };
  const refreshTokensRepository = { revokeAllForUser: jest.fn() };
  const service = new AdminService({
    database: { transaction: (work) => work(tx) },
    adminRepository,
    refreshTokensRepository,
    googleAccountsRepository: { listByUser: jest.fn().mockResolvedValue([]) },
    googleAccountAuth: {},
    googleOAuthClient: {},
    logger: pino({ level: 'silent' }),
  });
  return { service, adminRepository, refreshTokensRepository, tx };
}

describe('AdminService safety rules', () => {
  it.each([
    ['demote', { role: 'customer' }],
    ['suspend', { status: 'suspended' }],
  ])('refuses to %s the last active admin', async (_label, changes) => {
    const { service, adminRepository } = setup({ otherActiveAdmins: 0 });

    await expect(service.updateUser('acting', 'target', changes)).rejects.toMatchObject({
      statusCode: 409,
      code: 'LAST_ADMIN',
    });
    expect(adminRepository.updateUser).not.toHaveBeenCalled();
  });

  it('refuses to delete the last active admin', async () => {
    const { service, adminRepository } = setup({ otherActiveAdmins: 0 });

    await expect(service.deleteUser('acting', 'target')).rejects.toMatchObject({
      code: 'LAST_ADMIN',
    });
    expect(adminRepository.deleteUser).not.toHaveBeenCalled();
  });

  it('serialises admin changes with a database lock before checking', async () => {
    const { service, tx } = setup({ otherActiveAdmins: 1 });

    await service.updateUser('acting', 'target', { role: 'customer' });

    expect(tx.query.mock.calls[0][0]).toContain('pg_advisory_xact_lock');
  });

  it('revokes every session when suspending', async () => {
    const { service, refreshTokensRepository } = setup({ otherActiveAdmins: 1 });

    await service.updateUser('acting', 'target', { status: 'suspended' });

    expect(refreshTokensRepository.revokeAllForUser).toHaveBeenCalledWith(
      'target',
      expect.anything(),
    );
  });

  it('never lets an admin target themselves', async () => {
    const { service } = setup({ otherActiveAdmins: 5 });

    await expect(service.updateUser('me', 'me', { status: 'suspended' })).rejects.toMatchObject({
      code: 'CANNOT_MODIFY_SELF',
    });
    await expect(service.deleteUser('me', 'me')).rejects.toMatchObject({
      code: 'CANNOT_MODIFY_SELF',
    });
  });
});
