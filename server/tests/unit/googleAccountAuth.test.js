import { jest } from '@jest/globals';
import pino from 'pino';

import { GoogleReauthRequiredError } from '../../src/integrations/google/googleErrors.js';
import {
  GoogleAccountAuth,
  tokenContext,
} from '../../src/modules/google-accounts/googleAccountAuth.js';
import { TokenCipher } from '../../src/security/tokenCipher.js';
import { FakeGoogleOAuthClient } from '../support/fakeGoogle.js';

const cipher = new TokenCipher({ key: Buffer.alloc(32, 1) });
const owner = { userId: 'user-1', googleSub: 'sub-1' };

function buildAccount() {
  return {
    id: 'account-1',
    ...owner,
    accessTokenEnc: cipher.encrypt('old-access', tokenContext(owner, 'access_token')),
    refreshTokenEnc: cipher.encrypt('the-refresh', tokenContext(owner, 'refresh_token')),
    tokenExpiresAt: new Date(),
  };
}

function setup() {
  const repository = {
    updateAccessToken: jest.fn().mockResolvedValue(undefined),
    markReauthRequired: jest.fn().mockResolvedValue(undefined),
  };
  const auth = new GoogleAccountAuth({
    tokenCipher: cipher,
    googleOAuthClient: new FakeGoogleOAuthClient(),
    googleAccountsRepository: repository,
    logger: pino({ level: 'silent' }),
  });
  return { auth, repository };
}

describe('GoogleAccountAuth', () => {
  it('hands the work an authorized client built from the DECRYPTED tokens', async () => {
    const { auth } = setup();

    const credentials = await auth.withAccount(
      buildAccount(),
      async (client) => client.credentials,
    );

    expect(credentials).toMatchObject({ accessToken: 'old-access', refreshToken: 'the-refresh' });
  });

  it('re-encrypts and saves an access token that Google refreshed in the background', async () => {
    const { auth, repository } = setup();
    const expiresAt = new Date('2030-01-01T00:00:00Z');

    await auth.withAccount(buildAccount(), async (client) =>
      client.onTokensRefreshed({ accessToken: 'new-access', expiresAt }),
    );

    const [accountId, saved] = repository.updateAccessToken.mock.calls[0];
    expect(accountId).toBe('account-1');
    expect(saved.expiresAt).toBe(expiresAt);
    expect(saved.accessTokenEnc).not.toContain('new-access');
    expect(cipher.decrypt(saved.accessTokenEnc, tokenContext(owner, 'access_token'))).toBe(
      'new-access',
    );
  });

  it('marks the account reauth_required and raises 409 when Google revoked the grant', async () => {
    const { auth, repository } = setup();

    const attempt = auth.withAccount(buildAccount(), async () => {
      throw new GoogleReauthRequiredError(new Error('invalid_grant'));
    });

    await expect(attempt).rejects.toMatchObject({
      statusCode: 409,
      code: 'GOOGLE_REAUTH_REQUIRED',
    });
    expect(repository.markReauthRequired).toHaveBeenCalledWith(
      'account-1',
      'GOOGLE_ACCESS_REVOKED',
    );
  });

  it('treats tokens that no longer decrypt (key rotated) the same way', async () => {
    const { auth, repository } = setup();
    const account = { ...buildAccount(), refreshTokenEnc: 'v1.broken.value.here' };

    await expect(auth.withAccount(account, async () => 'never')).rejects.toMatchObject({
      code: 'GOOGLE_REAUTH_REQUIRED',
    });
    expect(repository.markReauthRequired).toHaveBeenCalled();
  });

  it('lets unrelated errors through untouched', async () => {
    const { auth, repository } = setup();

    await expect(
      auth.withAccount(buildAccount(), async () => {
        throw new Error('Drive is down');
      }),
    ).rejects.toThrow('Drive is down');
    expect(repository.markReauthRequired).not.toHaveBeenCalled();
  });
});
