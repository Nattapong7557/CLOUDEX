import fs from 'node:fs';
import path from 'node:path';

import express, { Router } from 'express';

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

/**
 * Serves the built React app (client/dist) from the API server, so production needs ONE process
 * on ONE origin — exactly like the Vite proxy in development. Same origin keeps SameSite=Strict
 * cookies working and needs no CORS.
 *
 * Two caching rules:
 *  - /assets/* files have a content hash in their name (main-3f9a1c.js). A new build gives a new
 *    name, so the browser may cache them "forever" (immutable).
 *  - index.html must never be cached — it is what points to the CURRENT hashed files. A stale copy
 *    would load last week's JavaScript after a deploy.
 *
 * SPA fallback: a browser opening /files/recent directly asks the server for that path. No such
 * file exists — the route lives in React Router — so any non-API GET that accepts HTML gets
 * index.html and React Router takes over in the browser.
 *
 * @param {{ distDir: string }} options
 * @returns {import('express').Router}
 */
export function createClientRouter({ distDir }) {
  const indexFile = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexFile)) {
    throw new Error(
      `SERVE_CLIENT is enabled but ${indexFile} does not exist — run "npm run build" first`,
    );
  }

  const router = Router();

  router.use(
    express.static(distDir, {
      index: false, // index.html goes through the no-cache fallback below
      setHeaders(res, filePath) {
        const isHashedAsset = filePath.startsWith(path.join(distDir, 'assets') + path.sep);
        res.set(
          'Cache-Control',
          isHashedAsset ? `public, max-age=${ONE_YEAR_SECONDS}, immutable` : 'no-cache',
        );
      },
    }),
  );

  router.get(/^(?!\/api(?:\/|$)).*/, (req, res, next) => {
    if (!req.accepts('html')) return next(); // e.g. a missing .js file → a real 404, not HTML
    res.set('Cache-Control', 'no-cache');
    res.sendFile(indexFile);
  });

  return router;
}
