import type { PageRef, PageResult } from "./check-page.ts";

/** Pages in progress: enough to fill batches. The API limiter still decides how many requests run. */
const WORKERS = 24;

export interface ScanJob {
  page: PageRef & { path?: string };
  language: string;
}
export interface ScanProgress {
  done: number;
  found: number;
  /** All pages are known, so `found` is the total. */
  listed: boolean;
}

/**
 * Checks pages while the rest are still being listed, several at a time.
 * Stops when the signal is aborted; a page that fails doesn't stop the others.
 */
export async function runScan(
  jobs: AsyncIterable<ScanJob>,
  check: (job: ScanJob) => Promise<PageResult>,
  on: {
    result: (r: PageResult) => void;
    failure: (job: ScanJob, e: Error) => void;
    progress: (p: ScanProgress) => void;
  },
  signal: AbortSignal,
): Promise<void> {
  const progress: ScanProgress = { done: 0, found: 0, listed: false };
  const report = () => on.progress({ ...progress });
  const queue: ScanJob[] = [];
  let wake = () => {};
  let listed = false;
  let listError: unknown;

  const worker = async () => {
    while (!signal.aborted) {
      const job = queue.shift();
      if (!job) {
        if (listed) return;
        await new Promise<void>((resolve) => {
          const before = wake;
          wake = () => (before(), resolve());
        });
        continue;
      }
      try {
        const r = await check(job);
        if (!signal.aborted) on.result(r);
      } catch (e) {
        if (!signal.aborted) on.failure(job, e as Error);
      }
      if (signal.aborted) return;
      progress.done++;
      report();
    }
  };
  const wakeAll = () => {
    const w = wake;
    wake = () => {};
    w();
  };
  signal.addEventListener("abort", wakeAll, { once: true });
  const workers = Array.from({ length: WORKERS }, worker);

  // Listing doesn't wait for checking, so the total is known early.
  try {
    for await (const job of jobs) {
      if (signal.aborted) break;
      queue.push(job);
      progress.found++;
      wakeAll();
    }
    progress.listed = !signal.aborted;
    report();
  } catch (e) {
    listError = e;
  }
  listed = true;
  wakeAll();
  // Stopping doesn't wait for the pages in progress; what they return is dropped.
  if (!signal.aborted) {
    const stopped = new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
    await Promise.race([Promise.all(workers), stopped]);
  }
  signal.removeEventListener("abort", wakeAll);
  if (listError) throw listError;
}
