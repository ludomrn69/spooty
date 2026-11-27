import { Logger } from '@nestjs/common';

/**
 * Minimal in-process job queue: runs at most `concurrency` jobs at once and ignores a job
 * whose key is already waiting or running.
 *
 * Nothing is persisted on purpose: the track statuses in the database are the source of
 * truth, and unfinished tracks are queued again when the app starts.
 */
export class WorkQueue<T> {
  private readonly waiting: { key: string; data: T }[] = [];
  /** Keys of the jobs waiting or running */
  private readonly keys = new Set<string>();
  private running = 0;
  private idleResolvers: (() => void)[] = [];
  private readonly logger: Logger;

  constructor(
    name: string,
    private readonly concurrency: number,
    private readonly worker: (data: T) => Promise<void>,
  ) {
    this.logger = new Logger(`WorkQueue:${name}`);
    if (!Number.isInteger(concurrency) || concurrency < 1) {
      throw new Error(
        `Invalid concurrency for queue "${name}": ${concurrency}`,
      );
    }
  }

  /** Returns false when a job with the same key is already waiting or running. */
  add(key: string, data: T): boolean {
    if (this.keys.has(key)) {
      return false;
    }
    this.keys.add(key);
    this.waiting.push({ key, data });
    this.drain();
    return true;
  }

  has(key: string): boolean {
    return this.keys.has(key);
  }

  get size(): number {
    return this.keys.size;
  }

  /** Resolves once no job is waiting or running (used by the tests). */
  onIdle(): Promise<void> {
    if (!this.keys.size) {
      return Promise.resolve();
    }
    return new Promise((resolve) => this.idleResolvers.push(resolve));
  }

  private drain(): void {
    while (this.running < this.concurrency) {
      const job = this.waiting.shift();
      if (!job) {
        return;
      }
      this.running++;
      Promise.resolve()
        .then(() => this.worker(job.data))
        .catch((err) =>
          this.logger.error(`Job ${job.key} failed: ${err?.stack ?? err}`),
        )
        .finally(() => {
          this.running--;
          this.keys.delete(job.key);
          this.drain();
          if (!this.keys.size) {
            this.idleResolvers.splice(0).forEach((resolve) => resolve());
          }
        });
    }
  }
}
