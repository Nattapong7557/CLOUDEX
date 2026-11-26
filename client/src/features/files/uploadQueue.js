import { toApiError } from '../../shared/api/ApiError.js';

const DEFAULT_PARALLEL_UPLOADS = 2;

/**
 * Upload queue as a plain JavaScript class — no React inside, so it is easy to test and to reason
 * about. React subscribes to it with `useSyncExternalStore` (see useUploadQueue).
 *
 * Each file is its own request: its own progress bar, cancellable on its own, and one failure
 * never sinks the others. At most `parallel` files upload at once.
 *
 * Item status: queued → uploading → done | failed | cancelled
 */
export class UploadQueue {
  #items = [];
  #listeners = new Set();
  #controllers = new Map();
  #nextId = 0;
  #upload;
  #onUploaded;
  #parallel;

  /**
   * @param {object} deps
   * @param {(input: { accountId: string, parentId?: string, file: File }, options: { signal: AbortSignal, onProgress: (fraction: number) => void }) => Promise<unknown>} deps.upload
   * @param {() => void} [deps.onUploaded]  e.g. refresh file lists
   * @param {number} [deps.parallel]
   */
  constructor({ upload, onUploaded = () => {}, parallel = DEFAULT_PARALLEL_UPLOADS }) {
    this.#upload = upload;
    this.#onUploaded = onUploaded;
    this.#parallel = parallel;
  }

  // ── store contract for useSyncExternalStore ──
  subscribe = (listener) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  getSnapshot = () => this.#items;

  // ── commands ──

  /** @param {File[]} files @param {{ accountId: string, parentId?: string }} target */
  enqueue(files, target) {
    const added = files.map((file) => ({
      id: ++this.#nextId,
      file,
      target,
      status: 'queued',
      progress: 0,
      error: null,
    }));
    this.#set([...this.#items, ...added]);
    this.#pump();
  }

  cancel(id) {
    const controller = this.#controllers.get(id);
    if (controller) controller.abort();
    else this.#patch(id, { status: 'cancelled' });
  }

  retry(id) {
    this.#patch(id, { status: 'queued', progress: 0, error: null });
    this.#pump();
  }

  clearFinished() {
    this.#set(this.#items.filter((item) => !['done', 'cancelled'].includes(item.status)));
  }

  /** Aborts everything still running (e.g. the page is closed). */
  dispose() {
    this.#controllers.forEach((controller) => controller.abort());
  }

  // ── internals ──

  /** Starts queued uploads while there are free slots. */
  #pump() {
    let free = this.#parallel - this.#items.filter((i) => i.status === 'uploading').length;
    for (const item of this.#items) {
      if (free <= 0) break;
      if (item.status !== 'queued') continue;
      free -= 1;
      this.#start(item);
    }
  }

  async #start(item) {
    const controller = new AbortController();
    this.#controllers.set(item.id, controller);
    this.#patch(item.id, { status: 'uploading' });
    try {
      await this.#upload(
        { ...item.target, file: item.file },
        {
          signal: controller.signal,
          onProgress: (progress) => this.#patch(item.id, { progress }),
        },
      );
      this.#patch(item.id, { status: 'done', progress: 1 });
      this.#onUploaded();
    } catch (error) {
      this.#patch(
        item.id,
        controller.signal.aborted
          ? { status: 'cancelled' }
          : { status: 'failed', error: toApiError(error) },
      );
    } finally {
      this.#controllers.delete(item.id);
      this.#pump();
    }
  }

  #patch(id, changes) {
    this.#set(this.#items.map((item) => (item.id === id ? { ...item, ...changes } : item)));
  }

  /** Immutable update + notify: React re-renders because the snapshot reference changed. */
  #set(items) {
    this.#items = items;
    this.#listeners.forEach((listener) => listener());
  }
}
