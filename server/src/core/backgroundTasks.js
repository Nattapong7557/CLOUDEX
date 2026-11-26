/**
 * Runs work that must not block an HTTP response (e.g. syncing a Drive after "Sync" is clicked)
 * and keeps track of it, so that:
 *  - errors are always logged instead of becoming "unhandled promise rejections";
 *  - graceful shutdown can wait for running work to finish (`drain`);
 *  - tests can wait for background work deterministically instead of sleeping.
 */
export class BackgroundTasks {
  #logger;
  #running = new Set();

  /** @param {{ logger: import('pino').Logger }} deps */
  constructor({ logger }) {
    this.#logger = logger;
  }

  /**
   * @param {string} name  Shown in logs.
   * @param {() => Promise<unknown>} work
   */
  run(name, work) {
    const task = Promise.resolve()
      .then(work)
      .catch((err) => this.#logger.error({ err, task: name }, 'Background task failed'))
      .finally(() => this.#running.delete(task));
    this.#running.add(task);
  }

  get size() {
    return this.#running.size;
  }

  /** Resolves when every task — including ones started while waiting — has finished. */
  async drain() {
    while (this.#running.size > 0) {
      await Promise.allSettled([...this.#running]);
    }
  }
}
