import type { PageResult } from "./check-page.ts";
import { normalizeId } from "./layout.ts";
import { type PageState, pageState } from "./page-state.ts";
import type { CheckFailure } from "./report.ts";

/** What is known about one page in one language. */
export interface Entry {
  /** First, cheap status; replaced by the result's own. */
  quick?: PageState;
  result?: PageResult;
  state?: PageState;
  error?: string;
  checking?: boolean;
}
export interface Snapshot {
  version: number;
  results: PageResult[];
  failures: CheckFailure[];
  /** For rendering: a new function with every change, so nothing stale is kept. */
  get: (pageId: string, language: string) => Entry | undefined;
}

/** Redrawing for every page of a large scan would be slower than the scan itself. */
const FLUSH_MS = 250;

/** Results of one site, outside React: thousands of updates cause only a few redraws. */
export class ResultStore {
  private readonly entries = new Map<string, Entry>();
  private readonly failed = new Map<string, CheckFailure>();
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private current: Snapshot = { version: 0, results: [], failures: [], get: () => undefined };

  private static key(pageId: string, language: string) {
    return `${language}|${normalizeId(pageId)}`;
  }

  get(pageId: string, language: string): Entry | undefined {
    return this.entries.get(ResultStore.key(pageId, language));
  }

  /** `now`: show it at once, for something the user is waiting for. */
  private patch(pageId: string, language: string, change: Partial<Entry>, now = false) {
    const key = ResultStore.key(pageId, language);
    this.entries.set(key, { ...this.entries.get(key), ...change });
    this.changed(now);
  }

  setQuick(states: Map<string, PageState>, language: string) {
    for (const [id, quick] of states) {
      const key = ResultStore.key(id, language);
      this.entries.set(key, { ...this.entries.get(key), quick });
    }
    this.changed(true);
  }

  setChecking(pageId: string, language: string, checking: boolean) {
    this.patch(pageId, language, { checking }, true);
  }

  setResult(r: PageResult, now = false) {
    this.failed.delete(ResultStore.key(r.page.id, r.language));
    this.patch(r.page.id, r.language, { result: r, state: pageState(r), error: undefined, checking: false }, now);
  }

  setFailure(pageId: string, name: string, language: string, error: string, now = false) {
    this.failed.set(ResultStore.key(pageId, language), { page: name, language, error });
    // An older result would look like the current one.
    this.patch(pageId, language, { error, result: undefined, state: undefined, checking: false }, now);
  }

  /** Forgets earlier results; the first statuses stay. */
  clear() {
    for (const [key, { quick }] of this.entries) {
      if (quick) this.entries.set(key, { quick });
      else this.entries.delete(key);
    }
    this.failed.clear();
    this.changed(true);
  }

  private changed(now: boolean) {
    if (now) return this.flush();
    this.timer ??= setTimeout(() => this.flush(), FLUSH_MS);
  }

  private flush() {
    clearTimeout(this.timer);
    this.timer = undefined;
    const results: PageResult[] = [];
    for (const e of this.entries.values()) if (e.result) results.push(e.result);
    this.current = {
      version: this.current.version + 1,
      results,
      failures: [...this.failed.values()],
      get: (pageId, language) => this.get(pageId, language),
    };
    this.listeners.forEach((l) => l());
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly snapshot = () => this.current;
}
