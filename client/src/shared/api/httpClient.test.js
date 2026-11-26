import { AxiosError } from 'axios';

import { ApiError } from './ApiError.js';
import { createHttpClient } from './httpClient.js';

/**
 * Fake network layer: `routes` maps "METHOD /url" to a list of responses served in order.
 * Every call is recorded so tests can assert exactly which requests were made.
 */
function createFakeAdapter(routes) {
  const calls = [];
  const adapter = async (config) => {
    const key = `${config.method.toUpperCase()} ${config.url}`;
    calls.push(key);
    const queue = routes[key];
    if (!queue?.length) throw new Error(`Unexpected request: ${key}`);
    const { status, data } = queue.shift();
    const response = { status, data, headers: {}, config, statusText: String(status) };
    if (status >= 400) {
      throw new AxiosError('Request failed', 'ERR_BAD_RESPONSE', config, null, response);
    }
    return response;
  };
  return { adapter, calls };
}

const unauthorized = { status: 401, data: { error: { code: 'UNAUTHORIZED', message: 'Auth' } } };
const ok = (data = { data: 'ok' }) => ({ status: 200, data });
const refreshFails = (code) => ({ status: 401, data: { error: { code, message: code } } });

describe('httpClient — transparent session refresh', () => {
  it('refreshes once on 401 and retries the original request', async () => {
    const { adapter, calls } = createFakeAdapter({
      'GET /files': [unauthorized, ok({ data: ['a.pdf'] })],
      'POST /auth/refresh': [ok()],
    });
    const { client } = createHttpClient({ adapter });

    const response = await client.get('/files');

    expect(response.data).toEqual({ data: ['a.pdf'] });
    expect(calls).toEqual(['GET /files', 'POST /auth/refresh', 'GET /files']);
  });

  it('makes only ONE refresh call when several requests fail at the same time', async () => {
    const { adapter, calls } = createFakeAdapter({
      'GET /a': [unauthorized, ok()],
      'GET /b': [unauthorized, ok()],
      'GET /c': [unauthorized, ok()],
      'POST /auth/refresh': [ok()],
    });
    const { client } = createHttpClient({ adapter });

    await Promise.all([client.get('/a'), client.get('/b'), client.get('/c')]);

    expect(calls.filter((call) => call === 'POST /auth/refresh')).toHaveLength(1);
  });

  it('ends the session and rejects with ApiError when the refresh fails', async () => {
    const { adapter } = createFakeAdapter({
      'GET /files': [unauthorized],
      'POST /auth/refresh': [refreshFails('SESSION_EXPIRED')],
    });
    const { client, setSessionExpiredHandler } = createHttpClient({ adapter });
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);

    const error = await client.get('/files').catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.code).toBe('SESSION_EXPIRED');
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it('treats REFRESH_TOKEN_ROTATED (another tab refreshed) as success and retries', async () => {
    const { adapter, calls } = createFakeAdapter({
      'GET /files': [unauthorized, ok()],
      'POST /auth/refresh': [refreshFails('REFRESH_TOKEN_ROTATED')],
    });
    const { client, setSessionExpiredHandler } = createHttpClient({ adapter });
    const onExpired = vi.fn();
    setSessionExpiredHandler(onExpired);

    await client.get('/files');

    expect(calls).toEqual(['GET /files', 'POST /auth/refresh', 'GET /files']);
    expect(onExpired).not.toHaveBeenCalled();
  });

  it('never tries to refresh for the login request itself (wrong password stays an error)', async () => {
    const { adapter, calls } = createFakeAdapter({
      'POST /auth/login': [refreshFails('INVALID_CREDENTIALS')],
    });
    const { client } = createHttpClient({ adapter });

    const error = await client.post('/auth/login', {}).catch((e) => e);

    expect(error.code).toBe('INVALID_CREDENTIALS');
    expect(calls).toEqual(['POST /auth/login']);
  });

  it('retries at most once — a second 401 after refreshing is returned as an error', async () => {
    const { adapter, calls } = createFakeAdapter({
      'GET /files': [unauthorized, unauthorized],
      'POST /auth/refresh': [ok()],
    });
    const { client } = createHttpClient({ adapter });

    const error = await client.get('/files').catch((e) => e);

    expect(error.status).toBe(401);
    expect(calls).toEqual(['GET /files', 'POST /auth/refresh', 'GET /files']);
  });

  it('maps a 502 from the dev proxy (API restarting) to SERVICE_UNAVAILABLE', async () => {
    const { adapter } = createFakeAdapter({ 'GET /files': [{ status: 502, data: '' }] });
    const { client } = createHttpClient({ adapter });

    const error = await client.get('/files').catch((e) => e);

    expect(error).toMatchObject({ status: 502, code: 'SERVICE_UNAVAILABLE' });
  });

  it('maps a network failure to ApiError NETWORK_ERROR', async () => {
    const adapter = async (config) => {
      throw new AxiosError('Network Error', 'ERR_NETWORK', config);
    };
    const { client } = createHttpClient({ adapter });

    const error = await client.get('/files').catch((e) => e);

    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });
});
