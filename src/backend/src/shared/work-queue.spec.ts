import { WorkQueue } from './work-queue';

const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
};

describe('WorkQueue', () => {
  it('never runs more jobs than the concurrency', async () => {
    let running = 0;
    let maxRunning = 0;
    const queue = new WorkQueue<number>('test', 2, async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
    });

    for (let i = 0; i < 6; i++) queue.add(`id-${i}`, i);
    await queue.onIdle();

    expect(maxRunning).toBe(2);
  });

  it('ignores a job whose key is already waiting or running', async () => {
    const gate = deferred();
    const done: number[] = [];
    const queue = new WorkQueue<number>('test', 1, async (n) => {
      await gate.promise;
      done.push(n);
    });

    expect(queue.add('id-1', 1)).toBe(true); // running
    expect(queue.add('id-2', 2)).toBe(true); // waiting
    expect(queue.add('id-1', 10)).toBe(false);
    expect(queue.add('id-2', 20)).toBe(false);
    gate.resolve();
    await queue.onIdle();

    expect(done).toEqual([1, 2]);
    // Finished jobs can be queued again
    expect(queue.add('id-1', 3)).toBe(true);
    await queue.onIdle();
  });

  it('keeps going after a failing job', async () => {
    const done: number[] = [];
    const queue = new WorkQueue<number>('test', 1, async (n) => {
      if (n === 1) throw new Error('boom');
      done.push(n);
    });

    queue.add('id-1', 1);
    queue.add('id-2', 2);
    await queue.onIdle();

    expect(done).toEqual([2]);
    expect(queue.size).toBe(0);
  });
});
