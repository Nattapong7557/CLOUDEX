/**
 * Thrown when Google says the stored grant is no longer valid: the user revoked access, changed
 * their password, or (in OAuth "Testing" mode) the 7-day refresh-token lifetime ran out.
 * The only fix is for the user to connect the account again.
 */
export class GoogleReauthRequiredError extends Error {
  constructor(cause) {
    super('Google access was revoked or expired — the account must be reconnected', { cause });
    this.name = 'GoogleReauthRequiredError';
  }
}

/** Normalises errors coming out of googleapis / google-auth-library. */
export function isInvalidGrant(err) {
  const data = err?.response?.data;
  return (
    data?.error === 'invalid_grant' ||
    err?.message === 'invalid_grant' ||
    // Some googleapis versions surface the token-endpoint failure as a 400 with this text.
    (typeof err?.message === 'string' && err.message.includes('invalid_grant'))
  );
}
