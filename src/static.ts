import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import type { MiddlewareHandler } from "hono";
import { ROOT_DIR } from "./paths.js";

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

/**
 * The panel shows text taken from other sites. It is always inserted as text,
 * never as HTML; the policy is a second barrier: only our own scripts run and
 * no other site can put the panel in a frame.
 */
const HEADERS = {
  "Cache-Control": "no-cache",
  "Content-Security-Policy":
    "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

export function staticFiles(webDir = join(ROOT_DIR, "web")): MiddlewareHandler {
  return async (c) => {
    try {
      const path = decodeURIComponent(new URL(c.req.url).pathname);
      const file = join(webDir, normalize(path === "/" ? "/index.html" : path));
      if (!file.startsWith(webDir + sep) || !(await stat(file)).isFile()) return c.notFound();
      return c.body(await readFile(file), 200, {
        ...HEADERS,
        "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
      });
    } catch {
      return c.notFound(); // missing file or malformed address
    }
  };
}
