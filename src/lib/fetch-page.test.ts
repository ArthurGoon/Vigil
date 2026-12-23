import assert from "node:assert/strict";
import { type IncomingMessage, type ServerResponse, createServer } from "node:http";
import { after, before, beforeEach, describe, it } from "node:test";
import { gzipSync } from "node:zlib";

process.env.VIGIL_FETCH_TIMEOUT_MS = "700"; // read when config loads, so the imports below come after
const { guardedLookup, isPrivateAddress } = await import("./address.js");
const { fetchPage } = await import("./fetch-page.js");
const { deliverWebhook } = await import("./notify.js");

const bomb = gzipSync(Buffer.alloc(200 << 20, 97)); // 200 MB of "a" in about 200 KB
const html = { "content-type": "text/html; charset=utf-8" };
const routes: Record<string, (req: IncomingMessage, res: ServerResponse) => void> = {
  "/ok": (_q, r) => r.writeHead(200, html).end("<p>oi</p>"),
  "/latin1": (_q, r) =>
    r.writeHead(200, { "content-type": "text/html; charset=iso-8859-1" }).end(Buffer.from("<p>Inscrições abertas</p>", "latin1")),
  "/404": (_q, r) => r.writeHead(404, html).end("nada"),
  "/redirect": (_q, r) => r.writeHead(302, { location: "/ok" }).end(),
  "/loop": (_q, r) => r.writeHead(302, { location: "/loop" }).end(),
  "/file": (_q, r) => r.writeHead(302, { location: "file:///etc/passwd" }).end(),
  "/gzip": (_q, r) => r.writeHead(200, { ...html, "content-encoding": "gzip" }).end(bomb),
  "/pdf": (_q, r) => r.writeHead(200, { "content-type": "application/pdf" }).end("%PDF-1.4"),
  "/stuck": (_q, r) => void r.writeHead(200, html).write("<p>metade"),
};
const server = createServer((req, res) => routes[req.url ?? ""](req, res));
let base = "";
let hits = 0;
server.on("request", () => hits++);

before(async () => {
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});
beforeEach(() => {
  process.env.VIGIL_ALLOW_PRIVATE = "1";
  hits = 0;
});

describe("fetchPage", () => {
  it("decodes the charset the server declares and follows redirects", async () => {
    assert.match((await fetchPage(`${base}/latin1`)).html, /Inscrições abertas/);
    assert.equal((await fetchPage(`${base}/redirect`)).finalUrl, `${base}/ok`);
  });

  it("says what went wrong", async () => {
    await assert.rejects(fetchPage(`${base}/404`), /HTTP 404/);
    await assert.rejects(fetchPage(`${base}/loop`), /vezes demais/);
    await assert.rejects(fetchPage(`${base}/file`), /http ou https/);
    await assert.rejects(fetchPage(`${base}/pdf`), /não é uma página de texto/);
    await assert.rejects(fetchPage("http://127.0.0.1:1/"), /Não consegui acessar/);
  });

  it("gives up on a body that never ends", async () => {
    await assert.rejects(fetchPage(`${base}/stuck`), /demorou demais/);
  });

  it("stops a compressed body at the limit instead of expanding it in memory", async () => {
    const before = process.memoryUsage().arrayBuffers;
    await assert.rejects(fetchPage(`${base}/gzip`), /grande demais/);
    assert.ok(process.memoryUsage().arrayBuffers - before < 20 << 20);
  });
});

describe("internal network", () => {
  it("is refused by default, without sending the request", async () => {
    delete process.env.VIGIL_ALLOW_PRIVATE;
    const port = new URL(base).port;
    for (const host of ["127.0.0.1", "localhost", "[::1]", "2130706433", "0x7f.1", "[::ffff:127.0.0.1]"]) {
      await assert.rejects(fetchPage(`http://${host}:${port}/ok`), /rede interna/, host);
    }
    const hook = await deliverWebhook(`${base}/ok`, {} as never);
    assert.match(hook.error ?? "", /rede interna/);
    assert.equal(hits, 0);
  });

  it("is refused at a redirect too", async () => {
    // The first stop is let through and the switch goes back on before the second one.
    routes["/turn"] = (_q, r) => {
      delete process.env.VIGIL_ALLOW_PRIVATE;
      r.writeHead(302, { location: "/ok" }).end();
    };
    await assert.rejects(fetchPage(`${base}/turn`), /rede interna/);
    assert.equal(hits, 1);
  });

  it("is refused when a name resolves to it", async () => {
    delete process.env.VIGIL_ALLOW_PRIVATE;
    const err = await new Promise((done) => guardedLookup("localhost", {}, (e) => done(e)));
    assert.match(String(err), /rede interna/);
  });

  it("knows the ranges", () => {
    for (const ip of ["10.1.2.3", "172.31.0.1", "192.168.0.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fe80::1", "fd00::1", "::ffff:10.0.0.1", "64:ff9b::a00:1"]) {
      assert.equal(isPrivateAddress(ip), true, ip);
    }
    for (const ip of ["8.8.8.8", "172.32.0.1", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) assert.equal(isPrivateAddress(ip), false, ip);
  });
});
