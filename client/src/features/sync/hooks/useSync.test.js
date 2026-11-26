import { countSyncProblems, isSyncActive } from './useSync.js';

const account = (overrides) => ({
  accountStatus: 'active',
  isSyncing: false,
  lastRun: { status: 'succeeded' },
  ...overrides,
});

describe('isSyncActive', () => {
  it('is true while any account syncs', () => {
    expect(isSyncActive({ accounts: [account(), account({ isSyncing: true })] })).toBe(true);
  });

  it('stays true briefly after a sync was requested (before the job shows up)', () => {
    expect(isSyncActive({ accounts: [account()] }, 1000, 3000)).toBe(true);
    expect(isSyncActive({ accounts: [account()] }, 1000, 20000)).toBe(false);
  });
});

describe('countSyncProblems', () => {
  it('counts accounts needing reconnection or whose last sync failed', () => {
    expect(
      countSyncProblems({
        accounts: [
          account(),
          account({ accountStatus: 'reauth_required' }),
          account({ lastRun: { status: 'failed' } }),
          account({ isSyncing: true, lastRun: { status: 'failed' } }), // retrying right now
        ],
      }),
    ).toBe(2);
  });

  it('is 0 before data loads', () => {
    expect(countSyncProblems(undefined)).toBe(0);
  });
});
