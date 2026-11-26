/**
 * Translates HTTP ↔ service calls. Contains no business logic.
 * Handlers are arrow functions so `this` stays bound when Express calls them.
 */
export class HealthController {
  #healthService;

  /** @param {{ healthService: import('./health.service.js').HealthService }} deps */
  constructor({ healthService }) {
    this.#healthService = healthService;
  }

  liveness = (_req, res) => {
    res.json({ data: this.#healthService.getLiveness() });
  };

  readiness = async (_req, res) => {
    const report = await this.#healthService.getReadiness();
    res.status(report.status === 'ok' ? 200 : 503).json({ data: report });
  };
}
