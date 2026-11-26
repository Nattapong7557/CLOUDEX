import {
  PERSONAL_PLAN_MAX_BYTES,
  toAccountQuota,
} from '../../src/modules/google-accounts/storageQuota.js';

const GIB = 1024 ** 3;
const TIB = 1024 ** 4;

describe('toAccountQuota', () => {
  it('personal Gmail: usage across all services against the personal limit', () => {
    expect(
      toAccountQuota({ usageBytes: 5 * GIB, usageInDriveBytes: 4 * GIB, limitBytes: 15 * GIB }),
    ).toEqual({ scope: 'personal', usedBytes: 5 * GIB, limitBytes: 15 * GIB });
  });

  it('largest personal plan (exactly 30 TiB) is still personal', () => {
    expect(
      toAccountQuota({
        usageBytes: TIB,
        usageInDriveBytes: TIB,
        limitBytes: PERSONAL_PLAN_MAX_BYTES,
      }).scope,
    ).toBe('personal');
  });

  it("organization pool (a university Workspace): shows the USER's own Drive usage, no limit", () => {
    // Real numbers seen while testing: 209 TB used of a 243 TB pool shared by the whole university.
    expect(
      toAccountQuota({ usageBytes: 209 * TIB, usageInDriveBytes: 3 * GIB, limitBytes: 243 * TIB }),
    ).toEqual({ scope: 'organization', usedBytes: 3 * GIB, limitBytes: null });
  });

  it('no limit reported → unlimited', () => {
    expect(
      toAccountQuota({ usageBytes: 7 * GIB, usageInDriveBytes: 6 * GIB, limitBytes: null }),
    ).toEqual({ scope: 'unlimited', usedBytes: 7 * GIB, limitBytes: null });
  });
});
