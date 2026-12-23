import { fetch } from "undici";
import type { NotifyPayload } from "../domain/types.js";
import { PrivateAddressError, assertPublicUrl } from "./address.js";
import { dispatcher } from "./fetch-page.js";

/** Optional per-watch webhook: one POST with JSON, one retry. Redirects count as failure. */
export async function deliverWebhook(
  webhookUrl: string,
  payload: NotifyPayload
): Promise<{ ok: boolean; error?: string }> {
  const body = JSON.stringify(payload);
  let error = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      assertPublicUrl(new URL(webhookUrl));
      const res = await fetch(webhookUrl, {
        dispatcher,
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": "Vigil/2.1" },
        body,
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
      });
      await res.body?.cancel().catch(() => {});
      if (res.ok) return { ok: true };
      error = `HTTP ${res.status}`;
    } catch (err) {
      const cause = err instanceof Error && err.cause instanceof PrivateAddressError ? err.cause : err;
      error = cause instanceof Error ? cause.message : "falhou";
      if (cause instanceof PrivateAddressError) break;
    }
  }
  return { ok: false, error };
}
