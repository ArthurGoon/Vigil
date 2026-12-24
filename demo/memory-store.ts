import type {
  Change,
  ChangeWithWatch,
  NewWatch,
  Snapshot,
  StoreApi,
  Watch,
  WatchPatch,
  WatchSummary,
} from "../src/domain/types.js";

/** Same contract as the SQLite store, kept in memory. demo.test.ts runs both side by side. */
export class MemoryStore implements StoreApi {
  private watches: Watch[] = [];
  private snapshots: Snapshot[] = [];
  private changes: Change[] = [];
  private lastId = { watch: 0, snapshot: 0, change: 0 };

  transaction<T>(fn: () => T): T {
    return fn();
  }

  insertWatch(input: NewWatch, now = new Date()): Watch {
    const watch: Watch = {
      id: ++this.lastId.watch,
      ...input,
      lastStatus: "pending",
      lastError: null,
      lastPreview: null,
      consecutiveErrors: 0,
      lastCheckedAt: null,
      lastChangedAt: null,
      lastManualCheckAt: null,
      nextCheckAt: now.toISOString(),
      createdAt: now.toISOString(),
    };
    this.watches.push(watch);
    return { ...watch };
  }

  getWatch(id: number): Watch | null {
    const watch = this.watches.find((w) => w.id === id);
    return watch ? { ...watch } : null;
  }

  listWatches(): WatchSummary[] {
    return this.watches
      .map((w) => {
        const own = this.changes.filter((c) => c.watchId === w.id);
        return { ...w, unseenChanges: own.filter((c) => !c.seenAt).length, totalChanges: own.length };
      })
      .reverse();
  }

  updateWatch(id: number, patch: WatchPatch): Watch | null {
    const watch = this.watches.find((w) => w.id === id);
    if (!watch) return null;
    Object.assign(watch, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
    return { ...watch };
  }

  deleteWatch(id: number): boolean {
    const before = this.watches.length;
    this.watches = this.watches.filter((w) => w.id !== id);
    this.snapshots = this.snapshots.filter((s) => s.watchId !== id);
    this.changes = this.changes.filter((c) => c.watchId !== id);
    return this.watches.length < before;
  }

  claimDue(limit: number, leaseSeconds: number, now = new Date(), exclude: number[] = []): Watch[] {
    const due = this.watches
      .filter((w) => w.isActive && w.nextCheckAt <= now.toISOString() && !exclude.includes(w.id))
      .sort((a, b) => a.nextCheckAt.localeCompare(b.nextCheckAt))
      .slice(0, Math.max(limit, 0));
    for (const watch of due) watch.nextCheckAt = new Date(now.getTime() + leaseSeconds * 1000).toISOString();
    return due.map((w) => ({ ...w }));
  }

  latestSnapshot(watchId: number): Snapshot | null {
    return this.snapshots.findLast((s) => s.watchId === watchId) ?? null;
  }

  insertSnapshot(input: Omit<Snapshot, "id">): Snapshot {
    const snapshot = { id: ++this.lastId.snapshot, ...input };
    this.snapshots.push(snapshot);
    return snapshot;
  }

  deleteSnapshots(watchId: number): void {
    this.snapshots = this.snapshots.filter((s) => s.watchId !== watchId);
  }

  prune(table: "snapshots" | "changes", watchId: number, keep: number): void {
    const newest = <T extends { id: number; watchId: number }>(rows: T[]) => {
      const drop = new Set(rows.filter((r) => r.watchId === watchId).slice(0, -keep));
      return rows.filter((r) => !drop.has(r));
    };
    if (table === "snapshots") this.snapshots = newest(this.snapshots);
    else this.changes = newest(this.changes);
  }

  insertChange(input: Omit<Change, "id" | "seenAt">): Change {
    const change = { id: ++this.lastId.change, ...input, seenAt: null };
    this.changes.push(change);
    return { ...change };
  }

  listChanges(opts: { watchId?: number; afterId?: number; limit?: number } = {}): ChangeWithWatch[] {
    return this.changes
      .filter((c) => (opts.watchId === undefined || c.watchId === opts.watchId) && c.id > (opts.afterId ?? 0))
      .reverse()
      .slice(0, Math.min(Math.max(Math.trunc(opts.limit ?? 50), 1), 200))
      .map((c) => {
        const watch = this.getWatch(c.watchId)!;
        return { ...c, watchLabel: watch.label, watchUrl: watch.url, monitorMode: watch.monitorMode };
      });
  }

  latestChangeId(): number {
    return this.changes.at(-1)?.id ?? 0;
  }

  unseenCount(): number {
    return this.changes.filter((c) => !c.seenAt).length;
  }

  markSeen(watchId?: number, now = new Date()): number {
    const rows = this.changes.filter((c) => !c.seenAt && (watchId === undefined || c.watchId === watchId));
    for (const change of rows) change.seenAt = now.toISOString();
    return rows.length;
  }
}
