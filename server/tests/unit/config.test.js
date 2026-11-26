import { ConfigError, loadConfig } from '../../src/config/env.js';
import { TEST_ENV } from './helpers/testApp.js';

describe('loadConfig', () => {
  it('applies defaults and maps env vars into a structured config', () => {
    const config = loadConfig({ ...TEST_ENV, NODE_ENV: 'development' });

    expect(config.server.port).toBe(4000);
    expect(config.server.trustProxy).toBe(false);
    expect(config.docs.enabled).toBe(true);
    expect(config.database.poolMax).toBe(10);
    expect(config.app.origin).toBe('http://localhost:5173');
    expect(config.log.pretty).toBe(true);
  });

  it('parses boolean strings correctly ("false" must become false)', () => {
    const config = loadConfig({ ...TEST_ENV, API_DOCS_ENABLED: 'false', TRUST_PROXY: 'true' });

    expect(config.docs.enabled).toBe(false);
    expect(config.server.trustProxy).toBe(true);
  });

  describe('TRUST_PROXY', () => {
    it.each([
      ['false', false],
      ['0', false],
      ['1', 1],
      ['3', 3],
      ['true', true],
    ])('maps "%s" to %p', (raw, expected) => {
      expect(loadConfig({ ...TEST_ENV, TRUST_PROXY: raw }).server.trustProxy).toBe(expected);
    });

    it.each(['yes', '-1', '1.5', '11', ''])('rejects "%s"', (raw) => {
      expect(() => loadConfig({ ...TEST_ENV, TRUST_PROXY: raw })).toThrow('TRUST_PROXY');
    });
  });

  it('normalises APP_ORIGIN to a bare origin', () => {
    const config = loadConfig({ ...TEST_ENV, APP_ORIGIN: 'http://localhost:5173/some/path' });
    expect(config.app.origin).toBe('http://localhost:5173');
  });

  it('returns a deeply frozen object so config cannot be mutated at runtime', () => {
    const config = loadConfig(TEST_ENV);

    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.server)).toBe(true);
  });

  it('fails fast and names every invalid variable', () => {
    const { DATABASE_URL: _omitted, ...withoutDatabase } = TEST_ENV;

    expect(() => loadConfig({ ...withoutDatabase, PORT: '99999' })).toThrow(ConfigError);
    try {
      loadConfig({ ...withoutDatabase, PORT: '99999' });
    } catch (err) {
      expect(err.message).toContain('DATABASE_URL');
      expect(err.message).toContain('PORT');
    }
  });

  it('rejects an invalid boolean string', () => {
    expect(() => loadConfig({ ...TEST_ENV, API_DOCS_ENABLED: 'yes' })).toThrow(ConfigError);
  });

  describe('production safety guards', () => {
    const SAFE_PRODUCTION = {
      ...TEST_ENV,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://cloudex.example.com',
      COOKIE_SECURE: 'true',
      RATE_LIMIT_ENABLED: 'true',
    };

    it('accepts a safe production configuration', () => {
      expect(loadConfig(SAFE_PRODUCTION).isProduction).toBe(true);
    });

    it.each([
      ['COOKIE_SECURE', { COOKIE_SECURE: 'false' }],
      ['RATE_LIMIT_ENABLED', { RATE_LIMIT_ENABLED: 'false' }],
      ['APP_ORIGIN', { APP_ORIGIN: 'http://cloudex.example.com' }],
      ['APP_ORIGIN', { APP_ORIGIN: 'http://localhost.evil.example' }],
      ['TRUST_PROXY', { TRUST_PROXY: 'true' }],
    ])('refuses to start in production when %s is unsafe', (variable, override) => {
      expect(() => loadConfig({ ...SAFE_PRODUCTION, ...override })).toThrow(variable);
    });

    it('accepts a proxy hop count in production (behind a PaaS load balancer)', () => {
      expect(loadConfig({ ...SAFE_PRODUCTION, TRUST_PROXY: '1' }).server.trustProxy).toBe(1);
    });

    it('allows plain http on localhost (a production build tried out locally)', () => {
      expect(() =>
        loadConfig({ ...SAFE_PRODUCTION, APP_ORIGIN: 'http://localhost:4000' }),
      ).not.toThrow();
    });

    it('does not apply the guards outside production', () => {
      expect(() => loadConfig({ ...TEST_ENV, COOKIE_SECURE: 'false' })).not.toThrow();
    });
  });

  it('resolves CLIENT_DIST_DIR to an absolute path', () => {
    const config = loadConfig({ ...TEST_ENV, CLIENT_DIST_DIR: 'some/dist' });
    expect(config.client.distDir).toMatch(/some[\\/]dist$/);
    expect(config.client.serve).toBe(false);
  });
});
