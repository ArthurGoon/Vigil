import { Agent, fetch, type Response } from "undici";
import { LIMITS } from "../config.js";
import { PrivateAddressError, assertPublicUrl, guardedLookup } from "./address.js";
import type { FetchResult } from "./html.js";

export const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36 Vigil/2.1 (+https://github.com/ArthurGoon/Vigil)";

/**
 * HTTP/2 when the site offers it. Some sites answer HTTP/1.1 clients that do
 * not look like a browser with an error page (Hacker News returns 419), and
 * the global fetch in Node only speaks HTTP/1.1.
 */
export const dispatcher = new Agent({ allowH2: true, connect: { lookup: guardedLookup } });

const TOO_BIG = "Página grande demais (limite de 3 MB)";
const TEXT_TYPE = /^(text\/|application\/(xhtml\+xml|xml|json|[\w.-]+\+(xml|json))\b)/i;

/** Errors of the network layer in words the panel can show. Ours pass through. */
function readable(err: unknown): Error {
  for (let e = err; e instanceof Error; e = e.cause) {
    if (e instanceof PrivateAddressError) return e;
    if (e.name === "TimeoutError") return new Error("A página demorou demais para responder");
  }
  return new Error("Não consegui acessar a página");
}

/** Follows redirects by hand, so that every stop goes through the address check. */
async function open(url: string, signal: AbortSignal): Promise<{ response: Response; finalUrl: string }> {
  let current = new URL(url);
  for (let hop = 0; hop <= LIMITS.maxRedirects; hop++) {
    assertPublicUrl(current);
    let response: Response;
    try {
      response = await fetch(current, {
        dispatcher,
        signal,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
        },
        redirect: "manual",
      });
    } catch (err) {
      throw readable(err);
    }
    const location = [301, 302, 303, 307, 308].includes(response.status) ? response.headers.get("location") : null;
    if (!location) return { response, finalUrl: current.href };
    await response.body?.cancel().catch(() => {});
    if (!URL.canParse(location, current.href)) throw new Error("A página redireciona para um endereço inválido");
    current = new URL(location, current);
  }
  throw new Error("A página redireciona vezes demais");
}

/** Reads the body up to the limit. Counts bytes after decompression, so a small gzip cannot expand in memory. */
async function readBody(response: Response): Promise<Buffer> {
  if (Number(response.headers.get("content-length") ?? 0) > LIMITS.maxHtmlBytes) {
    await response.body?.cancel().catch(() => {});
    throw new Error(TOO_BIG);
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for await (const chunk of response.body ?? []) {
      size += chunk.byteLength;
      if (size > LIMITS.maxHtmlBytes) break; // leaving the loop cancels the download
      chunks.push(chunk);
    }
  } catch (err) {
    throw readable(err);
  }
  if (size > LIMITS.maxHtmlBytes) throw new Error(TOO_BIG);
  return Buffer.concat(chunks);
}

function charsetOf(contentType: string | null, head: Buffer): string {
  const fromHeader = /charset=["']?([\w-]+)/i.exec(contentType ?? "")?.[1];
  if (fromHeader) return fromHeader;
  const sniff = head.subarray(0, 2048).toString("latin1");
  return /<meta[^>]+charset=["']?([\w-]+)/i.exec(sniff)?.[1] ?? "utf-8";
}

function decode(buf: Buffer, charset: string): string {
  try {
    return new TextDecoder(charset).decode(buf);
  } catch {
    return buf.toString("utf8");
  }
}

export async function fetchPage(url: string): Promise<FetchResult> {
  const { response, finalUrl } = await open(url, AbortSignal.timeout(LIMITS.fetchTimeoutMs));
  const type = response.headers.get("content-type");
  const refuse = async (message: string) => {
    await response.body?.cancel().catch(() => {});
    return new Error(message);
  };
  // A 404/500 page would be compared as if it were the real content.
  if (!response.ok) throw await refuse(`A página respondeu HTTP ${response.status}`);
  if (type && !TEXT_TYPE.test(type.trim())) throw await refuse("O endereço não é uma página de texto (PDF, imagem ou arquivo)");
  const buf = await readBody(response);
  return { html: decode(buf, charsetOf(type, buf)), httpStatus: response.status, finalUrl };
}
