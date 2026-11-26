import { HealthController } from './health.controller.js';
import { registerHealthDocs } from './health.docs.js';
import { createHealthRouter } from './health.routes.js';
import { HealthService } from './health.service.js';

/**
 * Module factory: wires the health module's own classes and exposes a uniform descriptor
 * `{ path, router, registerDocs }` that the app knows how to mount.
 *
 * @param {{ database: import('../../db/database.js').Database }} deps
 * @returns {import('../../app.js').ApiModule}
 */
export function createHealthModule({ database }) {
  const healthService = new HealthService({ database });
  const healthController = new HealthController({ healthService });

  return {
    path: '/health',
    router: createHealthRouter({ healthController }),
    registerDocs: registerHealthDocs,
  };
}
