import { ApiError } from '../../shared/api/ApiError.js';
import { UploadQueue } from './uploadQueue.js';

/** An upload whose outcome the test controls. */
function controllableUpload() {
  const pending = new Map();
  const upload = vi.fn(
    ({ file }, { signal, onProgress }) =>
      new Promise((resolve, reject) => {
        pending.set(file.name, { resolve, reject, onProgress });
        signal.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  );
  return { upload, pending };
}

const file = (name) => ({ name, size: 10 });
const statuses = (queue) => queue.getSnapshot().map((item) => `${item.file.name}:${item.status}`);
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('UploadQueue', () => {
  it('uploads at most two files at a time and starts the next one when a slot frees up', async () => {
    const { upload, pending } = controllableUpload();
    const queue = new UploadQueue({ upload });

    queue.enqueue([file('a'), file('b'), file('c')], { accountId: 'acc' });
    expect(statuses(queue)).toEqual(['a:uploading', 'b:uploading', 'c:queued']);

    pending.get('a').resolve();
    await flush();
    expect(statuses(queue)).toEqual(['a:done', 'b:uploading', 'c:uploading']);
    expect(upload.mock.calls[2][0]).toMatchObject({ accountId: 'acc', file: { name: 'c' } });
  });

  it('reports progress per file', () => {
    const { upload, pending } = controllableUpload();
    const queue = new UploadQueue({ upload });
    queue.enqueue([file('a')], { accountId: 'acc' });

    pending.get('a').onProgress(0.4);

    expect(queue.getSnapshot()[0].progress).toBe(0.4);
  });

  it('marks a failure with the API error and can retry it', async () => {
    const { upload, pending } = controllableUpload();
    const queue = new UploadQueue({ upload });
    queue.enqueue([file('a')], { accountId: 'acc' });

    pending
      .get('a')
      .reject(new ApiError({ status: 409, code: 'DRIVE_STORAGE_FULL', message: 'x' }));
    await flush();
    expect(queue.getSnapshot()[0]).toMatchObject({
      status: 'failed',
      error: { code: 'DRIVE_STORAGE_FULL' },
    });

    queue.retry(queue.getSnapshot()[0].id);
    expect(statuses(queue)).toEqual(['a:uploading']);
  });

  it('cancels a running upload (abort) and a queued one', async () => {
    const { upload } = controllableUpload();
    const queue = new UploadQueue({ upload, parallel: 1 });
    queue.enqueue([file('a'), file('b')], { accountId: 'acc' });
    const [a, b] = queue.getSnapshot();

    queue.cancel(b.id);
    queue.cancel(a.id);
    await flush();

    expect(statuses(queue)).toEqual(['a:cancelled', 'b:cancelled']);
    expect(upload).toHaveBeenCalledTimes(1); // b never started
  });

  it('notifies subscribers with a NEW snapshot on every change (what React needs)', () => {
    const { upload } = controllableUpload();
    const queue = new UploadQueue({ upload });
    const listener = vi.fn();
    queue.subscribe(listener);
    const before = queue.getSnapshot();

    queue.enqueue([file('a')], { accountId: 'acc' });

    expect(listener).toHaveBeenCalled();
    expect(queue.getSnapshot()).not.toBe(before);
  });
});
