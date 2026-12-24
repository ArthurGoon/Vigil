import { createApp } from "../src/app.js";
import { Checker, type Fetcher } from "../src/domain/check.js";
import { PageCache } from "../src/domain/probe.js";
import { Scheduler } from "../src/scheduler.js";
import { setClock } from "./clock.js";
import { MemoryStore } from "./memory-store.js";

export { setClock };

const NEVER = 2 ** 31 - 1;

/**
 * The real API, scheduler, checks and comparison, running inside a web page.
 * Only the two ends are replaced: SQLite by memory, and the network by
 * `fetcher`, which returns the example page.
 */
export function createDemo(fetcher: Fetcher) {
  const store = new MemoryStore();
  const checker = new Checker(store, fetcher);
  const app = createApp({ store, checker, pages: new PageCache(fetcher, 0) });
  // The page calls the ticks itself, one for each due time of the accelerated clock.
  const scheduler = new Scheduler(store, checker, { concurrency: 3, pollMs: NEVER });
  return {
    request: (path: string, init?: RequestInit) => app.request(path, init),
    /** When the scheduler has work again, in milliseconds. Infinity without active alerts. */
    nextCheck: () => Math.min(...store.listWatches().filter((w) => w.isActive).map((w) => Date.parse(w.nextCheckAt))),
    runDue: async () => void (await Promise.all(scheduler.tick())),
    stop: () => scheduler.stop(),
  };
}
