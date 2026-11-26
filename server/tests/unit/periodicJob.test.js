import { jest } from '@jest/globals';
import pino from 'pino';

import { PeriodicJob } from '../../src/jobs/periodicJob.js';

const logger = pino({ level: 'silent' });

/** A promise plus the function that settles it — lets a test decide when a task "finishes". */
function deferred() {
  let resolve;
  const promise = new Promise((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

describe('PeriodicJob', () => {
  it('never runs the task twice at the same time', async () => {
    const gate = deferred();
    const task = jest.fn(() => gate.promise);
    const job = new PeriodicJob({ name: 't', task, intervalSeconds: 60, logger });

    const first = job.runOnce();
    await job.runOnce(); // still busy → skipped, returns immediately
    expect(task).toHaveBeenCalledTimes(1);

    gate.resolve();
    await first;
    await job.runOnce();
    expect(task).toHaveBeenCalledTimes(2);
  });

  it('keeps working after a failed run', async () => {
    const task = jest.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce();
    const job = new PeriodicJob({ name: 't', task, intervalSeconds: 60, logger });

    await expect(job.runOnce()).resolves.toBeUndefined();
    await job.runOnce();
    expect(task).toHaveBeenCalledTimes(2);
  });

  it('runs immediately with runNow, and stop() waits for the run in progress', async () => {
    const gate = deferred();
    let finished = false;
    const task = jest.fn(async () => {
      await gate.promise;
      finished = true;
    });
    const job = new PeriodicJob({ name: 't', task, intervalSeconds: 60, logger });

    job.start({ runNow: true });
    await null; // the run begins on the next microtask
    expect(task).toHaveBeenCalledTimes(1);

    const stopped = job.stop();
    gate.resolve();
    await stopped;
    expect(finished).toBe(true);
  });
});
