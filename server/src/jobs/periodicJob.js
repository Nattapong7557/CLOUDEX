/**
 * Runs a task every N seconds in the background.
 *
 * Design choices:
 *  - A plain timer instead of a cron library: "every N seconds" is all that is needed.
 *  - Runs never overlap: if one is still busy when the next is due, the next is skipped.
 *  - `stop()` waits for the current run, so shutdown never cuts work in half.
 *  - A failing run is logged and the job keeps going — one bad run must not stop all future ones.
 */
export class PeriodicJob {
  #name;
  #task;
  #logger;
  #intervalMs;
  #timer = null;
  #current = null;

  /**
   * @param {object} options
   * @param {string} options.name
   * @param {() => Promise<unknown>} options.task
   * @param {number} options.intervalSeconds
   * @param {import('pino').Logger} options.logger
   */
  constructor({ name, task, intervalSeconds, logger }) {
    this.#name = name;
    this.#task = task;
    this.#intervalMs = intervalSeconds * 1000;
    this.#logger = logger;
  }

  /** @param {{ runNow?: boolean }} [options] */
  start({ runNow = false } = {}) {
    if (this.#timer) return;
    this.#timer = setInterval(() => this.runOnce(), this.#intervalMs);
    this.#timer.unref(); // the timer alone must not keep the process alive
    this.#logger.info({ job: this.#name, intervalSeconds: this.#intervalMs / 1000 }, 'Job started');
    if (runNow) this.runOnce();
  }

  async stop() {
    clearInterval(this.#timer);
    this.#timer = null;
    await this.#current;
  }

  /** Runs the task now unless a run is already in progress. */
  async runOnce() {
    if (this.#current) return;
    this.#current = Promise.resolve()
      .then(this.#task)
      .catch((err) => this.#logger.error({ err, job: this.#name }, 'Background job run failed'))
      .finally(() => {
        this.#current = null;
      });
    await this.#current;
  }
}
