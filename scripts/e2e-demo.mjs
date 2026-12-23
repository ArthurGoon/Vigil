// Abre a demonstração de docs/ no Chrome, em tela de computador e de celular, e percorre o que um visitante faria.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CHROME_CANDIDATES, launchChrome, navigate, screenshot } from "./cdp.mjs";

const docs = resolve(dirname(fileURLToPath(import.meta.url)), "../docs");
const out = mkdtempSync(join(tmpdir(), "vigil-demo-"));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const server = createServer((req, res) => {
  let path = decodeURIComponent(new URL(req.url, "http://x").pathname).replace(/^\/Vigil/, "");
  if (path.endsWith("/")) path += "index.html";
  const file = join(docs, path);
  if (!file.startsWith(docs) || !existsSync(file)) return res.writeHead(404).end();
  res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const problems = [];
let done = 0;
const check = (name, ok) => {
  assert.ok(ok, name);
  done++;
  console.log(`✓ ${name}`);
};

const browser = await launchChrome({ chromePath: CHROME_CANDIDATES.find(existsSync) });
browser.on((m) => {
  if (m.method === "Runtime.exceptionThrown") problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") problems.push(JSON.stringify(m.params.args));
  if (m.method === "Log.entryAdded" && m.params.entry.level === "error") problems.push(`${m.params.entry.text} ${m.params.entry.url ?? ""}`);
  if (m.method === "Network.requestWillBeSent" && !/^(data|blob):/.test(m.params.request.url) && !m.params.request.url.startsWith(origin)) problems.push(`pedido externo: ${m.params.request.url}`);
});

const SITE = 'document.querySelector("#page").contentDocument';
const PANEL = 'document.querySelector("#panel").contentDocument';
const CARD = `${SITE}.querySelector("vigil-ui")?.shadowRoot.querySelector(".card")`;

async function visit(name, width, height, mobile, draw) {
  const page = await browser.openPage(`${origin}/Vigil/evento.html`, { width, height });
  for (const domain of ["Runtime", "Log", "Network"]) await page.send(`${domain}.enable`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  await page.send("Emulation.setScrollbarsHidden", { hidden: true });
  await navigate(page, `${origin}/Vigil/`);
  const is = (expr) => page.evaluate(expr);
  const waitFor = async (expr) => {
    for (const until = Date.now() + 10_000; Date.now() < until; await sleep(60)) if (await is(expr)) return;
    throw new Error(`${name}: esperando ${expr}\n${problems.join("\n")}`);
  };
  const status = () => is('document.querySelector("#status").textContent');
  const edit = async (key, expected) => {
    await is(`document.querySelector('[data-edit="${key}"]').click()`);
    await waitFor(`document.querySelector("#status").textContent.includes(${JSON.stringify(expected)})`);
  };
  const fits = (doc) => is(`${doc}.documentElement.scrollWidth <= ${doc}.documentElement.clientWidth`);

  await waitFor('!document.querySelector("#pen").disabled');
  await waitFor(`!!${PANEL}?.querySelector(".welcome")`);
  check(`${name}: abre com o painel vazio e sem rolagem lateral`, (await fits("document")) && (await fits(PANEL)) && (await fits(SITE)));
  await screenshot(page, join(out, `${name}-1-inicio.png`));

  await draw(page, is, waitFor);
  await waitFor(`!!${CARD}?.querySelector(".btn.primary:not([disabled])")`);
  check(`${name}: a caneta reconhece o horário`, await is(`${CARD}.querySelector(".preview").textContent.includes("19h")`));
  await screenshot(page, join(out, `${name}-2-caneta.png`));
  await is(`${CARD}.querySelector(".btn.primary").click()`);
  await waitFor('!document.querySelector(\'[data-edit="time"]\').disabled');
  check(`${name}: a primeira leitura não gera aviso`, await is('document.querySelectorAll(".notice").length === 0'));

  await edit("notice", "continua igual");
  check(`${name}: mudança fora do trecho não gera aviso`, await is('document.querySelectorAll(".notice").length === 0'));
  await edit("down", "não respondeu");
  check(`${name}: site fora do ar vira erro, não mudança`, await is('document.querySelectorAll(".notice").length === 0'));
  await edit("down", "continua igual");
  await edit("time", "o aviso chegou");
  check(`${name}: o aviso traz o antes e o depois`, (await is('document.querySelector(".notice").textContent')).includes("“19h” virou “20h30”"));
  await sleep(1500);
  await screenshot(page, join(out, `${name}-3-aviso.png`));
  await is('document.querySelector(".notice .open").click()');
  await waitFor(`${PANEL}.querySelector(".diff ins")?.textContent === "20h30" && ${PANEL}.querySelector(".diff del")?.textContent === "19h"`);
  await sleep(1500);
  check(`${name}: o painel mostra o antes e o depois, já na parte visível`, (await fits(PANEL)) && (await is(`(() => { const r = ${PANEL}.querySelector(".diff").getBoundingClientRect(); return r.top >= 0 && r.bottom <= document.querySelector("#panel").clientHeight; })()`)));
  await screenshot(page, join(out, `${name}-4-painel.png`));

  // Extremos: cliques em sequência, tudo ligado, alerta apagado.
  await is('for (let i = 0; i < 6; i++) document.querySelector(\'[data-edit="time"]\').click()');
  await sleep(1200);
  await is('document.querySelector(\'[data-edit="tickets"]\').click(); document.querySelector(\'[data-edit="down"]\').click()');
  await waitFor('document.querySelector("#status").textContent.includes("não respondeu")');
  check(`${name}: no máximo três avisos na tela`, await is('document.querySelectorAll(".notice").length <= 3'));
  await is(`${PANEL}.querySelector(".menu-delete").click(); ${PANEL}.querySelector("#delete-confirm").click()`);
  await waitFor(`!!${PANEL}.querySelector(".welcome")`);
  await edit("down", "Nenhum alerta ativo");
  check(`${name}: sem alertas, a tela diz o que fazer`, (await status()).includes("Marque um trecho"));
  check(`${name}: sem erro no console nem pedido externo`, problems.length === 0);
}

const drawWithMouse = async (page, is, waitFor) => {
  await is('document.querySelector("#pen").click()');
  await waitFor(`!!${SITE}.querySelector("vigil-ui")?.shadowRoot.querySelector("canvas")`);
  await sleep(700);
  const box = await is(`(() => { const f = document.querySelector("#page").getBoundingClientRect(); const d = ${SITE}; const g = d.createRange(); g.selectNodeContents(d.querySelector(".time")); const r = g.getBoundingClientRect(); return { x: f.x + 1 + r.x + r.width / 2, y: f.y + 1 + r.y + r.height / 2, w: r.width / 2 + 14, h: r.height / 2 + 5 }; })()`);
  for (let i = 0; i <= 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    const at = { x: box.x + box.w * Math.cos(a), y: box.y + box.h * Math.sin(a), button: "left" };
    await page.send("Input.dispatchMouseEvent", { type: i === 0 ? "mousePressed" : "mouseMoved", ...at, buttons: 1, clickCount: 1 });
    if (i === 30) await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, buttons: 0, clickCount: 1 });
  }
};
const drawForMe = (_page, is) => is('document.querySelector("#show").click()');

try {
  await visit("computador", 1240, 1000, false, drawWithMouse);
  await visit("celular", 390, 844, true, drawForMe);
} catch (err) {
  console.error(err, problems);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  console.log(`\n${done} verificações ok. Imagens: ${out}`);
}
