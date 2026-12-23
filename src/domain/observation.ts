import { LIMITS } from "../config.js";
import { shortSummary, summarizeDiff } from "../lib/diff.js";
import {
  EmptyTextError,
  SelectorMissError,
  elementText,
  foldText,
  hashText,
  normalizeText,
  pageText as wholePage,
  parsePage,
} from "../lib/html.js";
import { type ChangeKind, MONITOR_MODES, type MonitorMode, type Watch } from "./types.js";

/**
 * Pure decision logic for a check: no database, no network.
 * check.ts fetches the page and persists; everything that decides
 * "did it change / should we alert" lives here so it can be tested.
 */

export type WatchTarget = Pick<Watch, "monitorMode" | "targetText" | "cssSelector">;

export type Observation = {
  key: string;
  /** Short human readable state, shown in the lists ("valor atual"). */
  preview: string;
  present: boolean;
  /** What is stored and diffed. Empty when the target is not on the page. */
  excerpt: string;
  /** Text around the target, to find the same spot after the target itself changes. Only without a selector. */
  context: SpotContext | null;
};

/** `gap` is the whitespace between the target and `after`. */
export type SpotContext = { before: string; after: string; gap: number };

export type PreviousSnapshot = {
  contentHash: string;
  contentText: string;
};

export type DetectedChange = {
  kind: ChangeKind;
  before: string;
  after: string;
  summary: string;
  diff: string;
};

export type CheckDecision = {
  observation: Observation;
  /** Same key as the latest snapshot: nothing to store. */
  unchanged: boolean;
  snapshotPayload: string;
  /** Set when this check must raise an alert. */
  change: DetectedChange | null;
};

export function normalizeMode(mode: string | null | undefined): MonitorMode {
  return (MONITOR_MODES as readonly string[]).includes(mode ?? "")
    ? (mode as MonitorMode)
    : "text_changed";
}

export function isPresenceMode(mode: MonitorMode): boolean {
  return mode === "text_appears" || mode === "text_disappears";
}

/**
 * Text used for the comparison.
 * - Appears/disappears: the whole page. A selector that no longer matches, or
 *   matches an element left empty, means the text went away, not a failure.
 * - Changed with a selector: only that element; a miss is an error.
 * - Changed without one: the page without menus and footers, unless the
 *   target only exists in them (many sites put the title inside <header>).
 */
export function pageTextFor(watch: WatchTarget, html: string, latest: PreviousSnapshot | null = null): string {
  const page = parsePage(html);
  if (isPresenceMode(normalizeMode(watch.monitorMode))) {
    if (watch.cssSelector) {
      try {
        return elementText(page, watch.cssSelector);
      } catch (err) {
        if (!(err instanceof SelectorMissError || err instanceof EmptyTextError)) throw err;
      }
    }
    return wholePage(page, { keepChrome: true });
  }
  if (watch.cssSelector) return elementText(page, watch.cssSelector);

  const full = wholePage(page, { keepChrome: true });
  let content: string;
  try {
    content = wholePage(page);
  } catch (err) {
    if (err instanceof EmptyTextError) return full;
    throw err;
  }
  const target = normalizeText(watch.targetText);
  const context = contextOf(watch, latest);
  return !locate(content, target, context) && locate(full, target, context) ? full : content;
}

/**
 * Finds `target` in `page` ignoring case and whitespace, even inside words:
 * the browser and the parser disagree on spaces between inline tags
 * ("R$<b>10</b>" reads "R$ 10" in one and "R$10" in the other).
 */
export function findText(page: string, target: string, from = 0): { index: number; length: number } | null {
  return finder(page)(target, from);
}

type Finder = (target: string, from?: number) => { index: number; length: number } | null;

const squash = (text: string) => normalizeText(text).replace(/\s+/g, "").toLowerCase();

/** Index of the page without whitespace, so each search is a plain indexOf mapped back to the original. */
function finder(page: string): Finder {
  let flat = "";
  const at: number[] = [];
  for (let i = 0; i < page.length; i++) {
    if (/\s/.test(page[i])) continue;
    const lower = page[i].toLowerCase();
    flat += lower;
    for (let k = 0; k < lower.length; k++) at.push(i);
  }
  return (target, from = 0) => {
    const wanted = squash(target);
    if (!wanted) return null;
    let start = 0;
    if (from > 0) while (start < at.length && at[start] < from) start++;
    const hit = flat.indexOf(wanted, start);
    if (hit < 0) return null;
    return { index: at[hit], length: at[hit + wanted.length - 1] + 1 - at[hit] };
  };
}

const CONTEXT_CHARS = 60;
/** Shorter than this, the text around the target is too common to identify the spot. */
const CONTEXT_MIN = 8;

type Spot = { index: number; end: number; context: SpotContext | null };

function onlyMatch(find: Finder, text: string, from = 0) {
  if (squash(text).length < CONTEXT_MIN) return null;
  const hit = find(text, from);
  return hit && !find(text, hit.index + 1) ? hit : null;
}

/**
 * Where the target is, or was. A price is its own text: once it changes,
 * searching for the old value finds nothing, or finds the same value on
 * another item. What surrounds it tells which spot is the right one.
 */
export function locate(page: string, target: string, context: SpotContext | null = null): Spot | null {
  const find = finder(page);
  const skipSpace = (i: number) => {
    while (i < page.length && /\s/.test(page[i])) i++;
    return i;
  };
  const found = (hit: { index: number; length: number }): Spot => {
    const end = hit.index + Math.max(hit.length, target.length);
    const next = skipSpace(end);
    return {
      index: hit.index,
      end,
      context: {
        before: page.slice(Math.max(0, hit.index - CONTEXT_CHARS), hit.index).trimEnd(),
        after: page.slice(next, next + CONTEXT_CHARS),
        gap: next - end,
      },
    };
  };

  const before = context && onlyMatch(find, context.before);
  if (before) {
    const index = skipSpace(before.index + before.length);
    const same = find(target, index);
    if (same && same.index === index) return found(same);
    const after = onlyMatch(find, context.after, index);
    return { index, end: after ? after.index - context.gap : Math.min(page.length, index + target.length), context };
  }
  const hit = find(target) ?? find(anchorOf(target));
  if (hit) return found(hit);
  const after = context && onlyMatch(find, context.after);
  if (!after) return null;
  const end = after.index - context.gap;
  return { index: Math.max(0, end - target.length), end, context };
}

/**
 * Start of the target used to find it again: a long target that changed in
 * the middle can still be located by how it begins, so the diff shows the
 * edit instead of "the text is gone".
 */
export function anchorOf(target: string, minChars = 24, maxWords = 8): string {
  const words = normalizeText(target).split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (const w of words) {
    out.push(w);
    if (out.join(" ").length >= minChars || out.length >= maxWords) break;
  }
  return out.join(" ");
}

const WINDOW_CHARS = 80;

export function buildObservation(
  watch: WatchTarget,
  pageText: string,
  previous: SpotContext | null = null
): Observation {
  const target = normalizeText(watch.targetText || "");
  const page = normalizeText(pageText);
  const present = target ? findText(page, target) !== null : false;
  const mode = normalizeMode(watch.monitorMode);

  if (isPresenceMode(mode)) {
    // Key only depends on presence, so edits elsewhere on the page are ignored.
    return {
      key: hashText(`${mode}:${present ? "1" : "0"}:${foldText(target)}`),
      preview: present ? "Está na página" : "Não está na página",
      present,
      excerpt: present ? target : "",
      context: null,
    };
  }

  // text_changed: with a selector the whole element is the excerpt,
  // otherwise a window of text around the target.
  let excerpt: string;
  let context: SpotContext | null = null;
  if (watch.cssSelector) {
    excerpt = page.slice(0, LIMITS.maxTextChars);
  } else {
    const spot = locate(page, target, previous);
    excerpt = spot ? page.slice(Math.max(0, spot.index - WINDOW_CHARS), spot.end + WINDOW_CHARS).trim() : "";
    excerpt = excerpt.slice(0, LIMITS.maxTextChars);
    context = spot?.context ?? previous;
  }
  return {
    key: hashText(excerpt ? `changed:${foldText(excerpt)}` : `changed:missing:${foldText(target)}`),
    preview: excerpt ? excerpt.slice(0, 400) : "O trecho não está na página",
    present,
    excerpt,
    context,
  };
}

export type ParsedSnapshot = { present: boolean | null; excerpt: string; context: SpotContext | null };

export function parseSnapshot(contentText: string): ParsedSnapshot {
  try {
    const parsed = JSON.parse(contentText) as { present?: unknown; excerpt?: unknown; context?: SpotContext };
    return {
      present: typeof parsed.present === "boolean" ? parsed.present : null,
      excerpt: typeof parsed.excerpt === "string" ? parsed.excerpt : contentText,
      context: parsed.context ?? null,
    };
  } catch {
    return { present: null, excerpt: contentText, context: null };
  }
}

/** Snapshots saved before 2.1 have no context, but their excerpt still holds the text around the target. */
function contextOf(watch: WatchTarget, latest: PreviousSnapshot | null): SpotContext | null {
  if (!latest || watch.cssSelector) return null;
  const { context, excerpt } = parseSnapshot(latest.contentText);
  return context ?? locate(excerpt, normalizeText(watch.targetText))?.context ?? null;
}

export function shouldNotify(
  mode: MonitorMode,
  hadLatest: boolean,
  prevPresent: boolean | null,
  next: Observation
): boolean {
  // First snapshot is the baseline, never an alert.
  if (!hadLatest) return false;
  if (mode === "text_appears") return !prevPresent && next.present;
  if (mode === "text_disappears") return Boolean(prevPresent) && !next.present;
  return true; // text_changed: caller only asks when the key differs
}

export function decideCheck(
  watch: WatchTarget,
  pageText: string,
  latest: PreviousSnapshot | null
): CheckDecision {
  const mode = normalizeMode(watch.monitorMode);
  const previous = latest ? parseSnapshot(latest.contentText) : null;
  const observation = buildObservation(watch, pageText, contextOf(watch, latest));
  const snapshotPayload = JSON.stringify({
    mode,
    present: observation.present,
    excerpt: observation.excerpt,
    ...(observation.context && { context: observation.context }),
  });

  if (latest && latest.contentHash === observation.key) {
    return { observation, unchanged: true, snapshotPayload, change: null };
  }

  if (!previous || !shouldNotify(mode, true, previous.present, observation)) {
    return { observation, unchanged: false, snapshotPayload, change: null };
  }

  const target = normalizeText(watch.targetText).replace(/\s+/g, " ");
  let change: DetectedChange;
  if (mode === "text_appears") {
    change = { kind: "appeared", before: "", after: target, summary: `Apareceu: “${target}”`, diff: `+${target}` };
  } else if (mode === "text_disappears") {
    change = { kind: "disappeared", before: target, after: "", summary: `Sumiu: “${target}”`, diff: `-${target}` };
  } else {
    const before = previous.excerpt;
    const after = observation.excerpt;
    change = {
      kind: "changed",
      before,
      after,
      summary: after ? shortSummary(before, after) : "O trecho não está mais na página",
      diff: summarizeDiff(before, after),
    };
  }
  return { observation, unchanged: false, snapshotPayload, change };
}
