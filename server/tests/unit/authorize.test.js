import { jest } from '@jest/globals';

import { authorize } from '../../src/middlewares/authenticate.js';

const run = (middleware, req) => {
  const next = jest.fn();
  middleware(req, {}, next);
  return next.mock.calls[0][0];
};

describe('authorize (RBAC)', () => {
  it('lets an allowed role through', () => {
    expect(run(authorize('admin'), { user: { role: 'admin' } })).toBeUndefined();
  });

  it('accepts any of several allowed roles', () => {
    expect(run(authorize('customer', 'admin'), { user: { role: 'customer' } })).toBeUndefined();
  });

  it('returns 403 FORBIDDEN for a role that is not allowed', () => {
    expect(run(authorize('admin'), { user: { role: 'customer' } })).toMatchObject({
      statusCode: 403,
      code: 'FORBIDDEN',
    });
  });

  it('returns 401 when authenticate did not run (no req.user)', () => {
    expect(run(authorize('admin'), {})).toMatchObject({ statusCode: 401 });
  });
});
