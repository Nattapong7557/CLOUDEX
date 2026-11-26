import { Router } from 'express';

/** @param {{ healthController: import('./health.controller.js').HealthController }} deps */
export function createHealthRouter({ healthController }) {
  const router = Router();
  router.get('/', healthController.liveness);
  router.get('/ready', healthController.readiness);
  return router;
}
