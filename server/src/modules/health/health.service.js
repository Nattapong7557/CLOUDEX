/**
 * Business logic for health checks. Knows nothing about HTTP or Express.
 *
 * - Liveness  → "is the process running?" (cheap, never touches dependencies)
 * - Readiness → "can it serve real traffic?" (checks the database)
 * Splitting the two is standard practice for load balancers and container orchestrators.
 */
export class HealthService {
  #database;
  #uptime;
  #now;

  /**
   * @param {object} deps
   * @param {{ ping(): Promise<void> }} deps.database
   * @param {() => number} [deps.uptime]  Seconds since process start (injectable for tests).
   * @param {() => Date} [deps.now]
   */
  constructor({ database, uptime = () => process.uptime(), now = () => new Date() }) {
    this.#database = database;
    this.#uptime = uptime;
    this.#now = now;
  }

  getLiveness() {
    return {
      status: 'ok',
      uptimeSeconds: Math.floor(this.#uptime()),
      timestamp: this.#now().toISOString(),
    };
  }

  async getReadiness() {
    const database = await this.#check(() => this.#database.ping());
    return {
      status: database === 'up' ? 'ok' : 'unavailable',
      checks: { database },
      timestamp: this.#now().toISOString(),
    };
  }

  async #check(probe) {
    try {
      await probe();
      return 'up';
    } catch {
      return 'down';
    }
  }
}
