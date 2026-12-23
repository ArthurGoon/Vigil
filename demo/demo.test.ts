import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

process.env.VIGIL_CHECK_COOLDOWN = "0";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { createApp } = await import("../src/app.js");
const { Checker } = await import("../src/domain/check.js");
const { PageCache } = await import("../src/domain/probe.js");
const { Store } = await import("../src/db/store.js");
// @ts-expect-error plain JS without types
const { build } = await import("./build.mjs");
const published = await import(join(root, "docs/vigil.js"));

type Request = (path: string, init?: RequestInit) => Response | Promise<Response>;
const event = readFileSync(join(root, "fixtures/demo/evento.html"), "utf8");
const url = "https://exemplo.com/evento.html";

/** What a visitor can do, plus the odd cases. Returns every answer of the API, without times. */
async function scenario(request: Request, site: { html: string; down: boolean }) {
  const log: unknown[] = [];
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await request(`/api${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    log.push([method, path, res.status, JSON.parse(JSON.stringify(await res.json(), (k, v) => (/(At|since)$/.test(k) && v ? "<hora>" : v)))]);
  };
  const look = async () => {
    await call("GET", "/watches");
    await call("GET", "/changes?after=0");
    for (const id of [1, 2, 3, 4]) {
      await call("GET", `/watches/${id}`);
      await call("GET", `/watches/${id}/changes`);
    }
  };
  const check = async () => {
    for (const id of [1, 2, 3, 4]) await call("POST", `/watches/${id}/check`);
  };

  await call("POST", "/probe", { url, selectors: ["#x", 'div[data-testid="time"]'], text: "19h" });
  await call("POST", "/watches", { url, label: "Horário", cssSelector: 'div[data-testid="time"]', targetText: "19h" });
  await call("POST", "/watches", { url, targetText: "19h" });
  await call("POST", "/watches", { url, targetText: "à venda", monitorMode: "text_appears" });
  await call("POST", "/watches", { url, targetText: "Ingressos esgotados", monitorMode: "text_disappears" });
  await call("POST", "/watches", { url: "nada", targetText: "x" });
  await look();
  for (const html of [
    event.replace("<main>", "<main><p>Faixa nova</p>"),
    event.replace(">19h<", ">20h30<").replace("Ingressos esgotados", "Ingressos à venda: lote extra"),
    event,
    event.replace('data-testid="time"', ""),
  ]) {
    site.html = html;
    await check();
    await look();
  }
  site.down = true;
  await check();
  await call("POST", "/watches/1/seen");
  await call("PATCH", "/watches/2", { targetText: "14 de março", intervalMinutes: 5 });
  await call("PATCH", "/watches/3", { isActive: false });
  site.down = false;
  await check();
  await call("DELETE", "/watches/4");
  await look();
  await call("POST", "/changes/seen");
  await look();
  return log;
}

function site() {
  const state = { html: event, down: false };
  const fetcher = async () => {
    if (state.down) throw new Error("A página respondeu HTTP 503");
    return { html: state.html, httpStatus: 200, finalUrl: url };
  };
  return { state, fetcher };
}

describe("demonstração publicada", () => {
  it("docs/ sai do código atual do produto (npm run build:demo)", async () => {
    for (const [path, content] of Object.entries((await build()) as Record<string, Buffer>)) {
      assert.ok(content.equals(readFileSync(join(root, "docs", path))), `docs/${path} está desatualizado`);
    }
  });

  it("responde exatamente como o servidor com SQLite", async () => {
    const real = site();
    const store = new Store(":memory:");
    const app = createApp({ store, checker: new Checker(store, real.fetcher), pages: new PageCache(real.fetcher, 0) });
    const demo = site();
    const expected = await scenario((path, init) => app.request(path, init), real.state);
    const got = await scenario(published.createDemo(demo.fetcher).request, demo.state);
    store.close();
    assert.deepEqual(got, expected);
    const changes = expected.flatMap((entry) => (entry as [string, string, number, { check?: { change?: { kind: string } } }])[3].check?.change ?? []);
    assert.deepEqual(changes.map((c) => c.kind), ["changed", "changed", "appeared", "disappeared", "changed", "changed"]);
  });

  it("não busca nada em outros sites", () => {
    const site = join(root, "docs");
    for (const file of ["index.html", "demo.js", "demo.css", "painel/index.html", "painel/style.css"]) {
      const text = readFileSync(join(site, file), "utf8").replace(/<a href="https:\/\/github\.com[^>]*>/g, "").replace(/placeholder="[^"]*"/g, "").replace(/http:\/\/www\.w3\.org\/\S*/g, "");
      assert.doesNotMatch(text, /https?:\/\//, file);
    }
    assert.ok(readdirSync(site).includes(".nojekyll"));
  });
});
