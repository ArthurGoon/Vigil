import { createApp } from "../src/app.js";
import { Checker, type Fetcher } from "../src/domain/check.js";
import { PageCache } from "../src/domain/probe.js";
import { MemoryStore } from "./memory-store.js";

/**
 * The real API, checks and comparison, running inside a web page. Only the
 * two ends are replaced: SQLite by memory, and the network by `fetcher`,
 * which returns the example page.
 */
export function createDemo(fetcher: Fetcher) {
  const store = new MemoryStore();
  const app = createApp({ store, checker: new Checker(store, fetcher), pages: new PageCache(fetcher, 0) });
  return { request: (path: string, init?: RequestInit) => app.request(path, init) };
}
