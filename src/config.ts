function numberEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

export const LIMITS = {
  minIntervalMinutes: numberEnv("VIGIL_MIN_INTERVAL", 5),
  defaultIntervalMinutes: 60,
  firstRetryMinutes: 15,
  maxBackoffMinutes: 24 * 60,
  manualCheckCooldownSeconds: numberEnv("VIGIL_CHECK_COOLDOWN", 10),
  maxHtmlBytes: 3 * 1024 * 1024,
  maxHtmlDepth: 1000,
  maxRedirects: 5,
  maxTextChars: 100_000,
  maxSnapshotsPerWatch: 20,
  maxChangesPerWatch: 200,
  fetchTimeoutMs: numberEnv("VIGIL_FETCH_TIMEOUT_MS", 15_000),
  claimLeaseSeconds: 120,
  schedulerConcurrency: numberEnv("VIGIL_CONCURRENCY", 3),
  schedulerPollMs: numberEnv("VIGIL_POLL_MS", 5000),
} as const;

export const PORT = numberEnv("PORT", 3000);

/** Off by default. Read on every request so tests can switch it. */
export const privateNetworkAllowed = (): boolean => process.env.VIGIL_ALLOW_PRIVATE === "1";
