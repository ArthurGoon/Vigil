import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { parse, type DefaultTreeAdapterTypes } from "parse5";

process.env.VIGIL_CHECK_COOLDOWN = "0";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { createApp } = await import("../src/app.js");
const { Checker } = await import("../src/domain/check.js");
const { PageCache } = await import("../src/domain/probe.js");
const { Store } = await import("../src/db/store.js");
// @ts-expect-error plain JS without types
const { build } = await import("./build.mjs");
// @ts-expect-error plain JS without types
const { SITES } = await import("./site/sites.js");
const { MemoryStore } = await import("./memory-store.js");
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
  it("traço com salto ou corda sobre a palavra dá lugar ao contorno limpo", async () => {
    const { cruza, temSalto } = await import(join(root, "demo/site/tinta.js"));
    const miolo = { x: 103, y: 108, w: 154, h: 34 };
    const volta = (n: number) => Array.from({ length: n + 1 }, (_, i) => ({ x: 180 + 100 * Math.cos((i / n) * 6.3 - 2), y: 125 + 40 * Math.sin((i / n) * 6.3 - 2) }));
    assert.equal(temSalto(volta(20)) || cruza(volta(20), miolo), false, "volta de 0,4 s com 20 pontos fica como a pessoa fez");
    assert.ok(temSalto(volta(5)), "poucos pontos");
    assert.ok(cruza([volta(40)[0], ...volta(40).slice(16)], miolo), "corda por cima da palavra");
  });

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

  it("o agendador escolhe os mesmos alertas que o do servidor", () => {
    const real = new Store(":memory:");
    const memory = new MemoryStore();
    const start = new Date("2027-01-01T18:00:00Z");
    const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
    for (const store of [real, memory]) {
      for (const minutes of [30, 5, 60, 10]) {
        const watch = { url, label: "x", cssSelector: null, targetText: "x", monitorMode: "text_changed" as const, intervalMinutes: 60, webhookUrl: null, isActive: true };
        const { id } = store.insertWatch(watch, start);
        store.updateWatch(id, { nextCheckAt: at(minutes).toISOString() });
      }
      store.updateWatch(4, { isActive: false });
    }
    for (const [limit, minutes, skip] of [[3, 0, []], [1, 31, []], [3, 31, [1]], [3, 32, []], [3, 90, []], [0, 90, []]] as const) {
      const [a, b] = [real, memory].map((store) => store.claimDue(limit, 120, at(minutes), [...skip]).map((w) => [w.id, w.nextCheckAt]));
      // SQLite returns the claimed rows in table order.
      assert.deepEqual(b!.sort(), a!.sort());
    }
    real.close();
  });

  it("a noite acelerada segue o intervalo e avisa na primeira checagem depois da mudança", async () => {
    const start = Date.parse("2027-01-01T18:00:00Z");
    const minutes = (n: number) => start + n * 60_000;
    const night = async (intervalMinutes: number) => {
      let now = start;
      const go = (time: number) => published.setClock((now = time));
      go(start);
      const demo = published.createDemo(async () => ({ html: now >= minutes(582) ? event.replace(">19h<", ">20h30<") : event, httpStatus: 200, finalUrl: url }));
      const body = JSON.stringify({ url, cssSelector: 'div[data-testid="time"]', targetText: "19h", intervalMinutes });
      await demo.request("/api/watches", { method: "POST", headers: { "content-type": "application/json" }, body });
      const checks: number[] = [];
      for (let next = demo.nextCheck(); next <= minutes(780); next = demo.nextCheck()) {
        go(next);
        await demo.runDue();
        checks.push((next - start) / 60_000);
      }
      const { changes } = await (await demo.request("/api/changes")).json();
      published.setClock(null);
      await demo.stop();
      return { checks: checks.length, first: checks[0], alerts: changes.map((c: { createdAt: string }) => (Date.parse(c.createdAt) - start) / 60_000) };
    };
    assert.deepEqual(await night(60), { checks: 13, first: 60, alerts: [600] });
    assert.deepEqual(await night(5), { checks: 156, first: 5, alerts: [585] });
    assert.deepEqual(await night(360), { checks: 2, first: 360, alerts: [720] });
  });

  it("todo texto dos sites fictícios pode ser trocado, e os trechos da história existem", () => {
    for (const [id, site] of Object.entries(SITES) as [string, { arquivo: string; endereco: string; principal: string; fora: string; textos: Record<string, string> }][]) {
      const texts = new Map<string, string>();
      const walk = (node: DefaultTreeAdapterTypes.Node, name: string | null) => {
        if ("tagName" in node && ["style", "title", "svg", "script"].includes(node.tagName)) return;
        const own = "attrs" in node ? (node.attrs.find((a) => a.name === "data-testid")?.value ?? name) : name;
        if ("value" in node && node.value.trim()) {
          assert.ok(own, `${id}: "${node.value.trim()}" sem nome`);
          texts.set(`[data-testid="${own}"]`, node.value.trim());
        }
        if ("childNodes" in node) for (const child of node.childNodes) walk(child, own);
      };
      walk(parse(readFileSync(join(root, "demo", site.arquivo), "utf8")), null);
      assert.deepEqual([...texts.keys()].sort(), Object.keys(site.textos).sort(), id);
      for (const [selector, after] of Object.entries(site.textos)) assert.notEqual(texts.get(selector), after);
      assert.ok(texts.has(site.principal) && texts.has(site.fora) && site.principal !== site.fora);
      assert.match(new URL(site.endereco).hostname, /\.example$/);
    }
  });

  it("não busca nada em outros sites", () => {
    const docs = join(root, "docs");
    const files = readdirSync(docs, { recursive: true, encoding: "utf8" }).filter((f) => /\.(html|css|js)$/.test(f) && !["vigil.js", "extensao.js", "caneta.js"].includes(f));
    assert.ok(files.length >= 14);
    for (const file of files) {
      const text = readFileSync(join(docs, file), "utf8")
        .replace(/<a (class="[^"]*" )?href="https:\/\/(github\.com|nodejs\.org)[^>]*>/g, "")
        .replace(/<meta property="og:[^>]*>/g, "")
        .replace(/git clone https:\S*/g, "")
        .replace(/https:\/\/\w+\.example/g, "")
        .replace(/placeholder="[^"]*"/g, "")
        .replace(/http:\/\/www\.w3\.org\/\S*/g, "");
      assert.doesNotMatch(text, /https?:\/\//, file);
    }
    assert.ok(existsSync(join(docs, ".nojekyll")));
  });
});
