import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import request from 'supertest';

import { buildTestApp } from './helpers/testApp.js';

describe('Serving the built client (SERVE_CLIENT=true)', () => {
  let distDir;
  let app;

  beforeAll(() => {
    distDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloudex-dist-'));
    fs.mkdirSync(path.join(distDir, 'assets'));
    fs.writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><div id="root"></div>');
    fs.writeFileSync(path.join(distDir, 'assets', 'main-abc123.js'), 'console.log(1)');
    fs.writeFileSync(path.join(distDir, 'favicon.svg'), '<svg/>');
    app = buildTestApp({ env: { SERVE_CLIENT: 'true', CLIENT_DIST_DIR: distDir } });
  });
  afterAll(() => fs.rmSync(distDir, { recursive: true, force: true }));

  it('serves index.html for client-side routes, never cached', async () => {
    const res = await request(app).get('/files/recent').set('Accept', 'text/html');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.text).toContain('id="root"');
    expect(res.headers['content-security-policy']).toBeDefined(); // helmet still applies
  });

  it('lets browsers cache content-hashed assets forever', async () => {
    const res = await request(app).get('/assets/main-abc123.js');

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  });

  it('does not mark un-hashed files as immutable', async () => {
    const res = await request(app).get('/favicon.svg');
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('never answers an unknown API route with HTML', async () => {
    const res = await request(app).get('/api/v1/does-not-exist').set('Accept', 'text/html');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });

  it('returns a real 404 for a missing script instead of index.html', async () => {
    const res = await request(app)
      .get('/assets/missing.js')
      .set('Accept', 'application/javascript');
    expect(res.status).toBe(404);
  });

  it('refuses to start when the build is missing', () => {
    const empty = path.join(distDir, 'nothing-here');
    expect(() => buildTestApp({ env: { SERVE_CLIENT: 'true', CLIENT_DIST_DIR: empty } })).toThrow(
      /npm run build/,
    );
  });
});
