import jwt from 'jsonwebtoken';

import { JwtService } from '../../src/security/jwtService.js';

const SECRET = 'unit-test-secret-that-is-at-least-32-characters';
const USER_ID = '6f1c2a5e-1b7d-4c55-9a4e-2f1f0f3b7c11';

describe('JwtService', () => {
  const service = new JwtService({ secret: SECRET, accessTokenTtlSeconds: 900 });

  it('round-trips the user id', () => {
    const token = service.signAccessToken(USER_ID);
    expect(service.verifyAccessToken(token)).toEqual({ userId: USER_ID });
  });

  it('puts only the minimum claims in the token (no role, no email)', () => {
    const payload = jwt.decode(service.signAccessToken(USER_ID));

    expect(payload).toMatchObject({ sub: USER_ID, iss: 'cloudex', aud: 'cloudex-api' });
    expect(payload.exp - payload.iat).toBe(900);
    expect(payload).not.toHaveProperty('role');
    expect(payload).not.toHaveProperty('email');
  });

  it('rejects a token signed with a different secret', () => {
    const forged = new JwtService({
      secret: 'another-secret-that-is-at-least-32-characters!!',
      accessTokenTtlSeconds: 900,
    }).signAccessToken(USER_ID);

    expect(() => service.verifyAccessToken(forged)).toThrow(
      expect.objectContaining({ code: 'INVALID_TOKEN', statusCode: 401 }),
    );
  });

  it('rejects an unsigned "alg: none" token (algorithm pinning)', () => {
    const unsigned = jwt.sign({ sub: USER_ID, iss: 'cloudex', aud: 'cloudex-api' }, null, {
      algorithm: 'none',
    });

    expect(() => service.verifyAccessToken(unsigned)).toThrow(
      expect.objectContaining({ code: 'INVALID_TOKEN' }),
    );
  });

  it('rejects a token whose payload was edited', () => {
    const [header, , signature] = service.signAccessToken(USER_ID).split('.');
    const tamperedPayload = Buffer.from(
      JSON.stringify({ sub: 'someone-else', iss: 'cloudex', aud: 'cloudex-api', exp: 9999999999 }),
    ).toString('base64url');

    expect(() => service.verifyAccessToken(`${header}.${tamperedPayload}.${signature}`)).toThrow(
      expect.objectContaining({ code: 'INVALID_TOKEN' }),
    );
  });

  it('reports an expired token as TOKEN_EXPIRED', () => {
    const expired = jwt.sign({}, SECRET, {
      algorithm: 'HS256',
      subject: USER_ID,
      issuer: 'cloudex',
      audience: 'cloudex-api',
      expiresIn: -10,
    });

    expect(() => service.verifyAccessToken(expired)).toThrow(
      expect.objectContaining({ code: 'TOKEN_EXPIRED', statusCode: 401 }),
    );
  });

  it('rejects a token issued for another audience', () => {
    const otherAudience = jwt.sign({}, SECRET, {
      algorithm: 'HS256',
      subject: USER_ID,
      issuer: 'cloudex',
      audience: 'some-other-api',
      expiresIn: 900,
    });

    expect(() => service.verifyAccessToken(otherAudience)).toThrow(
      expect.objectContaining({ code: 'INVALID_TOKEN' }),
    );
  });
});
