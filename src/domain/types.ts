// Data shapes shared by the store, the API, the checks and the browser demo. No Node imports here.

export const MONITOR_MODES = ["text_changed", "text_appears", "text_disappears"] as const;
export type MonitorMode = (typeof MONITOR_MODES)[number];

/** Health of the last check. News (a detected change) lives in the changes table. */
export type WatchStatus = "pending" | "ok" | "error";
export type ChangeKind = "changed" | "appeared" | "disappeared";

export type Watch = {
  id: number;
  label: string;
  url: string;
  cssSelector: string | null;
  monitorMode: MonitorMode;
  targetText: string;
  intervalMinutes: number;
  webhookUrl: string | null;
  isActive: boolean;
  lastStatus: WatchStatus;
  lastError: string | null;
  lastPreview: string | null;
  consecutiveErrors: number;
  lastCheckedAt: string | null;
  lastChangedAt: string | null;
  lastManualCheckAt: string | null;
  nextCheckAt: string;
  createdAt: string;
};

export type WatchSummary = Watch & { unseenChanges: number; totalChanges: number };

export type Snapshot = {
  id: number;
  watchId: number;
  contentHash: string;
  contentText: string;
  httpStatus: number | null;
  fetchedAt: string;
};

export type Change = {
  id: number;
  watchId: number;
  kind: ChangeKind;
  beforeText: string;
  afterText: string;
  summary: string;
  diff: string;
  createdAt: string;
  seenAt: string | null;
};

export type ChangeWithWatch = Change & { watchLabel: string; watchUrl: string; monitorMode: MonitorMode };

export type NewWatch = {
  label: string;
  url: string;
  cssSelector: string | null;
  monitorMode: MonitorMode;
  targetText: string;
  intervalMinutes: number;
  webhookUrl: string | null;
  isActive: boolean;
};

export type WatchPatch = Partial<
  NewWatch & {
    lastStatus: WatchStatus;
    lastError: string | null;
    lastPreview: string | null;
    consecutiveErrors: number;
    lastCheckedAt: string | null;
    lastChangedAt: string | null;
    lastManualCheckAt: string | null;
    nextCheckAt: string;
  }
>;

/** What the app needs from persistence. SQLite implements it; the browser demo uses an in-memory version. */
export interface StoreApi {
  transaction<T>(fn: () => T): T;
  insertWatch(input: NewWatch, now?: Date): Watch;
  getWatch(id: number): Watch | null;
  listWatches(): WatchSummary[];
  updateWatch(id: number, patch: WatchPatch): Watch | null;
  deleteWatch(id: number): boolean;
  latestSnapshot(watchId: number): Snapshot | null;
  insertSnapshot(input: Omit<Snapshot, "id">): Snapshot;
  deleteSnapshots(watchId: number): void;
  prune(table: "snapshots" | "changes", watchId: number, keep: number): void;
  insertChange(input: Omit<Change, "id" | "seenAt">): Change;
  listChanges(opts?: { watchId?: number; afterId?: number; limit?: number }): ChangeWithWatch[];
  latestChangeId(): number;
  unseenCount(): number;
  markSeen(watchId?: number, now?: Date): number;
}

/** Body of the webhook. */
export type NotifyPayload = {
  watchId: number;
  label: string;
  url: string;
  kind: ChangeKind;
  summary: string;
  diff: string;
  detectedAt: string;
};
