import * as z from "zod";
import { type FetchResult, foldText, pageText, pageTitle, parsePage, selectText } from "../lib/html.js";
import type { Fetcher } from "./check.js";
import { findText } from "./observation.js";

/**
 * The extension sees the page after JavaScript ran; the checks only see the
 * HTML that fetch returns. Before saving, the extension asks the server to
 * look at the same URL and say what it can actually find there: which of the
 * candidate selectors works, and whether the text exists at all.
 */

export const probeSchema = z.object({
  url: z.string().url().refine((u) => /^https?:\/\//i.test(u), "Use uma URL http ou https"),
  selectors: z.array(z.string().max(1000)).max(8).default([]),
  text: z.string().max(2000).default(""),
});

export type ProbeResult = {
  title: string;
  /** First candidate that matches exactly one element containing the text, or null. */
  selector: string | null;
  /** What the check will compare when that selector is used. */
  selectorText: string;
  /** The captured text exists somewhere in the fetched HTML. */
  textFound: boolean;
  candidates: { selector: string; matches: number; hasText: boolean }[];
};

const squash = (s: string) => foldText(s).replace(/\s+/g, "");

/**
 * Share of the captured words that exist in the element's text. The browser
 * and the parser do not agree on text order and spacing in every layout, so the
 * selector check is by words, not by one contiguous string.
 */
export function wordCoverage(captured: string, text: string): number {
  const words = foldText(captured).split(" ").filter((w) => w.length > 1 || /\w/.test(w));
  if (!words.length) return 0;
  const haystack = squash(text);
  const found = words.filter((w) => haystack.includes(w.replace(/\s+/g, ""))).length;
  return found / words.length;
}

type CacheEntry = { at: number; page: Promise<FetchResult> };
const CACHE_MS = 60_000;

/** Short cache so adjusting the scope (maior/menor) does not refetch the page every click. */
export class PageCache {
  private readonly entries = new Map<string, CacheEntry>();

  constructor(private readonly fetcher: Fetcher, private readonly ttlMs = CACHE_MS) {}

  get(url: string): Promise<FetchResult> {
    const now = Date.now();
    for (const [key, entry] of this.entries) {
      if (now - entry.at >= this.ttlMs) this.entries.delete(key);
    }
    const hit = this.entries.get(url);
    if (hit) return hit.page;
    const page = this.fetcher(url);
    this.entries.set(url, { at: now, page });
    page.catch(() => this.entries.delete(url));
    return page;
  }
}

export function probeHtml(html: string, selectors: string[], text: string): ProbeResult {
  const page = parsePage(html);
  const wanted = squash(text);
  const candidates = selectors.map((selector) => {
    const found = selectText(page, selector);
    return {
      selector,
      matches: found?.count ?? 0,
      hasText: Boolean(found && wanted && (squash(found.text).includes(wanted) || wordCoverage(text, found.text) >= 0.8)),
      text: found?.text ?? "",
    };
  });

  const chosen = candidates.find((c) => c.matches === 1 && c.hasText) ?? null;

  let full = "";
  try {
    full = pageText(page, { keepChrome: true });
  } catch {
    // no text at all: nothing to find
  }

  return {
    title: pageTitle(page),
    selector: chosen?.selector ?? null,
    selectorText: chosen ? chosen.text.slice(0, 1200) : "",
    textFound: Boolean(text.trim()) && findText(full, text) !== null,
    candidates: candidates.map(({ selector, matches, hasText }) => ({ selector, matches, hasText })),
  };
}

export async function probe(cache: PageCache, raw: unknown): Promise<ProbeResult> {
  const input = probeSchema.parse(raw);
  const page = await cache.get(input.url);
  return probeHtml(page.html, input.selectors, input.text);
}
