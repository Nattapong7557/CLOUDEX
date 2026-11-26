import request from 'supertest';

import { buildTestApp, createFakeDatabase } from './helpers/testApp.js';

describe('Health endpoints', () => {
  it('GET /api/v1/health → 200 liveness inside the data envelope', async () => {
    const res = await request(buildTestApp()).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
    expect(Number.isInteger(res.body.data.uptimeSeconds)).toBe(true);
    expect(new Date(res.body.data.timestamp).toString()).not.toBe('Invalid Date');
  });

  it('GET /api/v1/health/ready → 200 when the database is reachable', async () => {
    const res = await request(buildTestApp()).get('/api/v1/health/ready');

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'ok', checks: { database: 'up' } });
  });

  it('GET /api/v1/health/ready → 503 when the database is down', async () => {
    const app = buildTestApp({ database: createFakeDatabase({ reachable: false }) });
    const res = await request(app).get('/api/v1/health/ready');

    expect(res.status).toBe(503);
    expect(res.body.data).toMatchObject({ status: 'unavailable', checks: { database: 'down' } });
  });
});

describe('Request IDs', () => {
  it('generates an X-Request-Id for every response', async () => {
    const res = await request(buildTestApp()).get('/api/v1/health');
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('reuses a safe client-supplied X-Request-Id', async () => {
    const res = await request(buildTestApp())
      .get('/api/v1/health')
      .set('X-Request-Id', 'client-trace-12345');
    expect(res.headers['x-request-id']).toBe('client-trace-12345');
  });

  it('replaces an unsafe client-supplied X-Request-Id (log injection guard)', async () => {
    const res = await request(buildTestApp())
      .get('/api/v1/health')
      .set('X-Request-Id', '<script>alert(1)</script> FAKE LOG LINE');
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('Error handling', () => {
  it('unknown route → 404 with the standard error envelope and request ID', async () => {
    const res = await request(buildTestApp()).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.error).toEqual({
      code: 'ROUTE_NOT_FOUND',
      message: 'Route GET /api/v1/does-not-exist not found',
      requestId: res.headers['x-request-id'],
    });
  });

  it('malformed JSON body → 400 MALFORMED_JSON', async () => {
    const res = await request(buildTestApp())
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{"broken": ');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('MALFORMED_JSON');
  });

  it('JSON body over the size limit → 413 PAYLOAD_TOO_LARGE', async () => {
    const res = await request(buildTestApp())
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ blob: 'x'.repeat(200 * 1024) }));

    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

describe('Security headers and CORS', () => {
  it('sets hardened headers and hides the framework', async () => {
    const res = await request(buildTestApp()).get('/api/v1/health');

    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
  });

  it('allows the configured frontend origin with credentials', async () => {
    const res = await request(buildTestApp())
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173');

    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('rejects any other origin with 403', async () => {
    const res = await request(buildTestApp())
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example');

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CORS_ORIGIN_DENIED');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('API documentation', () => {
  it('serves the OpenAPI document including the health paths', async () => {
    const res = await request(buildTestApp()).get('/api/docs/openapi.json');

    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.1.0');
    expect(Object.keys(res.body.paths)).toEqual(
      expect.arrayContaining(['/health', '/health/ready']),
    );
  });

  it('serves the Swagger UI page', async () => {
    const res = await request(buildTestApp()).get('/api/docs/').redirects(1);

    expect(res.status).toBe(200);
    expect(res.text).toContain('CLOUDEX API Docs');
  });

  it('is not mounted when API_DOCS_ENABLED=false', async () => {
    const app = buildTestApp({ env: { API_DOCS_ENABLED: 'false' } });
    const res = await request(app).get('/api/docs/openapi.json');

    expect(res.status).toBe(404);
  });
});
