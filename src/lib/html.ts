import { createHash } from "node:crypto";
import { selectAll } from "css-select";
import { type ChildNode, type Document, Element, Text, isTag } from "domhandler";
import { parse } from "parse5";
import { adapter } from "parse5-htmlparser2-tree-adapter";
import { LIMITS } from "../config.js";

export type FetchResult = {
  html: string;
  httpStatus: number;
  finalUrl: string;
};

export class SelectorMissError extends Error {
  constructor(selector: string) {
    super(`O seletor não encontrou nada na página: ${selector}`);
    this.name = "SelectorMissError";
  }
}

export class EmptyTextError extends Error {
  constructor() {
    super("A página veio sem texto nesse ponto (pode depender de JavaScript)");
    this.name = "EmptyTextError";
  }
}

/**
 * Trims every line and drops blank lines, so indentation and markup nesting
 * never count as a change. Accents are composed: "ã" typed as one character
 * or as "a" + "~" looks the same on screen and must compare the same.
 */
export function normalizeText(input: string): string {
  return input
    .normalize("NFC")
    .replace(/\u00a0/g, " ")
    .replace(/[\u200b-\u200d\ufeff]/g, "")
    .split("\n")
    .map((line) => line.replace(/[ \t\r\f\v]+/g, " ").trim())
    .join("\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

/**
 * Comparison form of a text: one line, single spaces, lower case. The browser
 * (innerText) and the parser break lines in different places, so matching and
 * hashing must not depend on where the line breaks fall.
 */
export function foldText(input: string): string {
  return normalizeText(input).replace(/\s+/g, " ").toLowerCase();
}

export function hashText(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

// Reading the page

/** Never shown as text, so never compared. */
const HIDDEN = new Set(["script", "style", "noscript", "template", "svg", "iframe"]);
/** Menus and footers: left out when the whole page is read for "changed". */
const CHROME = new Set(["nav", "footer", "header"]);
/** Minified HTML has no whitespace between blocks: "<li>A</li><li>B</li>" would read "AB". */
const BLOCKS = new Set(
  "address article aside blockquote dd div dl dt figcaption figure form h1 h2 h3 h4 h5 h6 li main ol p pre section table tr td th ul".split(" ")
);

/**
 * Same tree a browser builds. Browsers stop nesting at about 500 levels; a
 * page far beyond that is broken or hostile, and would stall the process.
 */
export function parsePage(html: string): Document {
  const depth = new WeakMap<object, number>();
  const track = (parent: object, node: object) => {
    const d = (depth.get(parent) ?? 0) + 1;
    if (d > LIMITS.maxHtmlDepth) throw new Error("A página tem uma estrutura funda demais para ler");
    depth.set(node, d);
  };
  return parse(html, {
    treeAdapter: {
      ...adapter,
      appendChild(parent, node) {
        track(parent, node);
        adapter.appendChild(parent, node);
      },
      insertBefore(parent, node, reference) {
        track(parent, node);
        adapter.insertBefore(parent, node, reference);
      },
    },
  });
}

const endsWord = (s: string) => /[\p{L}\p{N}]$/u.test(s.slice(-2));
const startsWord = (s: string) => /^[\p{L}\p{N}]/u.test(s.slice(0, 2));

/**
 * Text of a subtree in one pass. "<span>Pleno</span><span>Remoto</span>" is
 * laid out apart by CSS but would read "PlenoRemoto", so two sibling elements
 * that touch letter to letter get a space; "1.899" + ",90" stays glued.
 */
function textOf(nodes: readonly ChildNode[], skipChrome: boolean): string {
  const out: string[] = [];
  const walk = (children: readonly ChildNode[]) => {
    let gap = -1; // where a space may go, if the previous sibling is an element that ended in a letter
    for (const node of children) {
      if (node instanceof Text) {
        out.push(node.data);
        gap = -1;
      } else if (isTag(node) && !HIDDEN.has(node.name) && !(skipChrome && CHROME.has(node.name))) {
        if (node.name === "br") {
          out.push("\n");
          gap = -1;
          continue;
        }
        const start = out.length;
        walk(node.children);
        let first = start;
        while (first < out.length && !out[first]) first++;
        if (gap >= 0 && first < out.length && startsWord(out[first])) out[gap] = " ";
        let last = out.length - 1;
        while (last >= start && !out[last]) last--;
        const word = last >= start && endsWord(out[last]);
        if (BLOCKS.has(node.name)) out.push("\n");
        gap = word && !BLOCKS.has(node.name) ? out.push("") - 1 : -1;
      }
    }
  };
  walk(nodes);
  return out.join("");
}

function isHidden(el: Element): boolean {
  for (let n: unknown = el; n instanceof Element; n = n.parent) if (HIDDEN.has(n.name)) return true;
  return false;
}

function imageText(el: Element): string {
  const img = el.name === "img" ? el : (selectAll("img", el.children) as Element[])[0];
  if (!img) return "";
  const src = img.attribs.src || img.attribs["data-src"] || "";
  return img.attribs.alt || (src ? `IMG:${src}` : "");
}

/** Text of the elements matched by a selector, or null if it matches nothing. */
export function selectText(page: Document, cssSelector: string): { text: string; count: number } | null {
  let found: Element[];
  try {
    found = (selectAll(cssSelector, page.children) as Element[]).filter((el) => !isHidden(el));
  } catch {
    return null; // not a valid selector
  }
  if (!found.length) return null;
  const raw = found
    .map((el) => {
      const text = textOf(el.children, false);
      return text.trim() ? text : imageText(el);
    })
    .join("\n");
  return { text: normalizeText(raw), count: found.length };
}

/** Text of the whole page. Throws if there is none, which is what a page built by JavaScript looks like. */
export function pageText(page: Document, opts: { keepChrome?: boolean } = {}): string {
  const body = (selectAll("body", page.children) as Element[])[0];
  const text = normalizeText(textOf(body ? body.children : page.children, !opts.keepChrome));
  if (!text) throw new EmptyTextError();
  return text;
}

/** Text of one element. The selector was taken from the live page, so header and nav count. */
export function elementText(page: Document, cssSelector: string): string {
  const found = selectText(page, cssSelector);
  if (!found) throw new SelectorMissError(cssSelector);
  if (!found.text) throw new EmptyTextError();
  return found.text;
}

export function pageTitle(page: Document): string {
  const og = (selectAll("meta[property='og:title']", page.children) as Element[])[0]?.attribs.content;
  const title = (selectAll("title", page.children) as Element[]).find((el) => !isHidden(el));
  return normalizeText(og || (title ? textOf(title.children, false) : "")).replace(/\s+/g, " ").slice(0, 200);
}
