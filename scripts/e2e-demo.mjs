// Abre a demonstração de docs/ no Chrome, em tela de computador e de celular, e percorre o que um visitante faria: a noite, a caneta, o painel e o desafio.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CHROME_CANDIDATES, launchChrome, navigate, screenshot } from "./cdp.mjs";

const docs = resolve(dirname(fileURLToPath(import.meta.url)), "../docs");
const out = mkdtempSync(join(tmpdir(), "vigil-demo-"));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8" };
const server = createServer((req, res) => {
  if (req.url === "/favicon.ico") return res.writeHead(204).end(); // o Chrome pede ao abrir a página de texto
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

const SITE = 'document.querySelector("#site").contentDocument';
const CARD = `${SITE}.querySelector("vigil-ui")?.shadowRoot.querySelector(".card")`;
const text = (sel) => `document.querySelector(${JSON.stringify(sel)}).textContent.replaceAll("\\u00a0", " ")`;
const click = (sel) => `document.querySelector(${JSON.stringify(sel)}).click()`;
const shown = (sel) => `!document.querySelector(${JSON.stringify(sel)}).hidden`;
const act = (n) => `document.querySelector("#cena").dataset.ato === "${n}"`;

async function open(name, width, height, { mobile = false, reduced = false } = {}) {
  const page = await browser.openPage(`${origin}/Vigil/licencas.txt`, { width, height });
  for (const domain of ["Runtime", "Log", "Network"]) await page.send(`${domain}.enable`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
  await page.send("Emulation.setScrollbarsHidden", { hidden: true });
  if (reduced) await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await navigate(page, `${origin}/Vigil/`);
  const is = (expr) => page.evaluate(expr);
  const waitFor = async (expr, ms = 25_000) => {
    for (const until = Date.now() + ms; Date.now() < until; await sleep(40)) if (await is(expr)) return;
    throw new Error(`${name}: esperando ${expr}\n${problems.join("\n")}`);
  };
  return {
    page,
    is,
    waitFor,
    ok: async (what, expr) => check(`${name}: ${what}`, typeof expr === "string" ? await is(expr) : expr),
    photo: (n) => screenshot(page, join(out, `${name}-${n}.png`)),
    fits: () => is("document.documentElement.scrollWidth <= document.documentElement.clientWidth"),
    async close() {
      check(`${name}: sem erro no console nem pedido externo`, problems.length === 0);
      await browser.send("Target.closeTarget", { targetId: page.targetId });
    },
  };
}

/** Desenha em volta de um elemento do site com o mouse de verdade. */
async function circle({ page, is }, selector) {
  const b = await is(`(() => { const f = document.querySelector("#site").getBoundingClientRect(), d = ${SITE}, g = d.createRange(); g.selectNodeContents(d.querySelector('${selector}')); const r = g.getBoundingClientRect(); return { x: f.x + r.x + r.width / 2, y: f.y + r.y + r.height / 2, w: r.width / 2 + 12, h: r.height / 2 + 5 }; })()`);
  for (let i = 0; i <= 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    const at = { x: b.x + b.w * Math.cos(a), y: b.y + b.h * Math.sin(a), button: "left", clickCount: 1 };
    await page.send("Input.dispatchMouseEvent", { type: i ? "mouseMoved" : "mousePressed", ...at, buttons: 1 });
    if (i === 30) await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at, buttons: 0 });
  }
}

/** Desenha em volta de "Esgotado" sem esperar a caneta, no ritmo de uma mão, com o mouse ou com o dedo. */
async function circleByHand({ page, is }, ms, finger) {
  const b = await is(`(() => { const f = document.querySelector("#site").getBoundingClientRect(), d = ${SITE}, g = d.createRange(); g.selectNodeContents(d.querySelector("[data-testid=lugares]")); const r = g.getBoundingClientRect(); return { x: f.x + r.x + r.width / 2, y: f.y + r.y + r.height / 2, w: r.width / 2 + 17, h: r.height / 2 + 13 }; })()`);
  const steps = Math.round(ms / 28), start = Date.now();
  for (let i = 0; i <= steps + 1; i++) {
    const a = (Math.min(i, steps) / steps) * 6.3 - 2, end = i > steps;
    const at = { x: b.x + b.w * Math.cos(a), y: b.y + b.h * Math.sin(a) };
    if (finger) await page.send("Input.dispatchTouchEvent", { type: end ? "touchEnd" : i ? "touchMove" : "touchStart", touchPoints: end ? [] : [at] });
    else await page.send("Input.dispatchMouseEvent", { type: end ? "mouseReleased" : i ? "mouseMoved" : "mousePressed", ...at, button: "left", buttons: end ? 0 : 1, clickCount: 1 });
    await sleep(Math.max(0, start + (ms * i) / steps - Date.now()));
  }
}

/** Quem desenha direto no site, com o exemplo ainda passando, fica com um traço limpo em volta da palavra. */
async function straightToThePen(v, finger) {
  const { waitFor, ok } = v;
  const inked = `(() => {
    const el = ${SITE}.querySelector("[data-testid=lugares]"), g = el.ownerDocument.createRange(), ink = document.querySelector("#risco"), p = ink.ownerSVGElement.createSVGPoint();
    g.selectNodeContents(el);
    const r = g.getBoundingClientRect(), b = ink.getBBox();
    for (let i = 1; i < 40; i++) for (let j = 1; j < 12; j++) {
      p.x = r.x + 4 + ((r.width - 8) * i) / 40;
      p.y = r.y + r.height * (0.2 + (0.6 * j) / 12);
      if (ink.isPointInFill(p)) return "por cima";
    }
    return b.x < r.x && b.x + b.width > r.right && b.y < r.y && b.y + b.height > r.bottom ? "em volta" : "fora do lugar";
  })()`;
  const moments = [["com o exemplo desenhando", `${act(1)} && document.querySelector("#risco").getAttribute("d") === "" && !!${SITE}.querySelector("vigil-ui")`, 1400, 1100], ["com a noite passando", act(2), 900, 400]];
  for (const [when, ready, pause, ms] of moments) {
    await navigate(v.page, `${origin}/Vigil/`);
    await waitFor(ready);
    await sleep(pause);
    await circleByHand(v, ms, finger);
    await waitFor(`!!${CARD} && document.querySelector("#folha").hidden`);
    await sleep(500);
    await ok(`traço direto no site, ${when}: contorna sem riscar a palavra`, `${CARD}.querySelector(".preview").textContent.startsWith("Esgotado") && ${inked} === "em volta"`);
  }
}

async function key({ page }, name) {
  for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: name, code: name });
}

/** Clica em Vigiar na ficha da caneta e pula a noite. */
async function watchAndWake(v) {
  await v.waitFor(`!!${CARD}?.querySelector(".btn.primary:not([disabled])")`);
  await v.is(`${CARD}.querySelector(".btn.primary").click()`);
  await v.waitFor(`${act(2)} && ${text("#relogio")} !== "18h00"`);
  await v.is(click("#grande"));
  await v.waitFor(act(3));
}

async function desktop() {
  const v = await open("computador", 1240, 800);
  const { is, waitFor, ok } = v;
  await straightToThePen(v, false);
  await watchAndWake(v);
  await ok("o traço direto vale a noite inteira", `${text("#antes")} === "Esgotado" && ${text("#depois")} === "38 lugares, R$ 60"`);
  await navigate(v.page, `${origin}/Vigil/`);
  await waitFor(act(2));
  await waitFor(`${text("#ronda")}.includes("fora do seu círculo")`);
  await ok("mudança fora do círculo não gera aviso", 'document.querySelector("#aviso").hidden');
  await waitFor(act(3));
  await waitFor(shown("#aviso"));
  await ok("a abertura roda sozinha e termina com o aviso certo", `${text("#aviso")}.includes("“Esgotado” virou “38 lugares, R$ 60”")`);
  await ok("de hora em hora são 13 checagens e 18 minutos de atraso", `${text("#resumo")}.includes("18 minutos depois, com 13 checagens e 1 aviso")`);
  await ok("sem rolagem lateral", await v.fits());
  await v.photo("1-manha");

  await is('document.querySelector("#lua").focus()');
  await key(v, "Home");
  await ok("a lua volta ao começo pelo teclado", `${text("#relogio")} === "18h00" && ${SITE}.querySelector("[data-testid=lugares]").textContent === "Esgotado"`);
  await key(v, "ArrowRight");
  await ok("a seta anda uma checagem", 'document.querySelector("#lua").getAttribute("aria-valuenow") === "1"');
  await key(v, "End");
  await ok("o fim mostra de novo a manhã", `${shown("#fala-3")} && ${SITE}.querySelector("[data-testid=lugares]").textContent === "38 lugares, R$ 60"`);

  await is(click("#aviso button"));
  const PANEL = 'document.querySelector("#painel iframe").contentDocument';
  await waitFor(`${PANEL}?.querySelector(".diff ins")?.textContent.includes("38 lugares")`);
  await ok("o aviso abre o painel com o antes e o depois", `document.querySelector("#painel").open && ${PANEL}.querySelector(".diff del").textContent.includes("Esgotado")`);
  await v.photo("2-painel");
  await is(click("#painel button"));

  await is(click(".abas button:nth-child(2)"));
  await waitFor(`${act(1)} && ${text("#grande")} === "Circule por mim"`);
  await circle(v, "[data-testid=preco]");
  await waitFor(`!!${CARD}`);
  await ok("a caneta reconhece o preço circulado com o mouse", `${CARD}.querySelector(".preview").textContent.includes("4.380")`);
  await v.photo("3-caneta");
  const bigger = `[...${CARD}.querySelectorAll("button")].find((b) => b.textContent.includes("Maior"))`;
  for (let i = 0; i < 5 && !(await is(`${bigger}.disabled`)); i++) await is(`${bigger}.click()`);
  await ok("a ficha aumenta o trecho até a página", `${CARD}.querySelector(".preview").textContent.includes("Recife")`);
  await watchAndWake(v);
  await ok("com um bloco grande, o aviso é o da mudança das 3h42", `${text("#resumo")}.includes("18 minutos depois, com 13 checagens e 1 aviso")`);
  await is(click(".abas button:nth-child(2)"));
  await waitFor(`${act(1)} && ${text("#grande")} === "Circule por mim"`);
  await circle(v, "[data-testid=preco]");
  await watchAndWake(v);
  await ok("o preço traz o antes e o depois", `${text("#antes")} === "R$ 4.380" && ${text("#depois")} === "R$ 2.790"`);
  for (const [minutes, summary] of [[5, "3 minutos depois, com 156 checagens"], [1440, "14 horas e 18 min depois, com 1 checagem"]]) {
    await is(click(`#ritmo input[value="${minutes}"]`));
    await waitFor(`${act(3)} && ${text("#resumo")}.includes("${summary}")`);
    await ok(`intervalo de ${minutes} minutos: ${summary}`, true);
  }

  await ok("o trecho circulado segue para o desafio", 'document.querySelector("#dono").src.endsWith("passagem.html")');
  await challenge(v, "preco");
  await v.close();
}

/** Trocar fora, trocar dentro, enganar e derrubar o site. */
async function challenge({ is, waitFor, ok, photo, fits }, id) {
  const flip = `document.querySelector("#dono").contentDocument.querySelector("[data-testid=${id}]").click()`;
  const says = (part) => waitFor(`${text("#d-fato")}.includes(${JSON.stringify(part)})`);
  await is('document.documentElement.style.scrollBehavior = "auto"; document.querySelector(".jogo").scrollIntoView()');
  await sleep(500);
  await is(flip.replace(`testid=${id}`, "testid=faixa"));
  await says("nem se mexe");
  await ok("desafio: trocar fora do círculo não acorda ninguém", `${text("#d-avisos")} === "0"`);
  await is(flip);
  await says("Pego às");
  await ok("desafio: trocar dentro gera um aviso", `${text("#d-avisos")} === "1"`);
  await photo("4-desafio");
  await sleep(700);
  await is(flip);
  await sleep(600);
  await is(flip);
  await says("Ponto seu");
  await ok("desafio: trocar e desfazer entre duas checagens passa despercebido", `${text("#d-avisos")} === "1" && ${text("#d-enganos")} === "1"`);
  await is(click("#d-queda"));
  await says("Erro não é mudança");
  await ok("desafio: site fora do ar vira erro, não aviso", `${text("#d-avisos")} === "1"`);
  await is(click("#d-queda"));
  await is(click("#d-pausa"));
  await sleep(150);
  const paused = await is(text("#d-hora"));
  await sleep(500);
  await ok("desafio: o relógio para", `${text("#d-hora")} === ${JSON.stringify(paused)}`);
  await ok("sem rolagem lateral no fim", await fits());
}

async function phone() {
  const v = await open("celular", 390, 844, { mobile: true });
  const { is, waitFor, ok } = v;
  await waitFor(`${act(1)} && !!${SITE}.querySelector("vigil-ui")`);
  await ok("abre sem rolagem lateral", await v.fits());
  await straightToThePen(v, true);
  await navigate(v.page, `${origin}/Vigil/`);
  await waitFor(`${act(1)} && !!${SITE}.querySelector("vigil-ui")`);
  await is(click(".abas button:nth-child(3)"));
  await waitFor(`${text("#grande")} === "Pegar a caneta" || ${text("#grande")} === "Circule por mim"`);
  await is(`(async () => { const b = document.querySelector("#grande"); if (b.textContent === "Pegar a caneta") b.click(); })()`);
  await waitFor(`${text("#grande")} === "Circule por mim"`);
  await is(click("#grande"));
  await waitFor(`!!${CARD}?.querySelector(".btn.primary:not([disabled])")`);
  await v.photo("1-caneta");
  await watchAndWake(v);
  await ok("a data da consulta traz o antes e o depois", `${text("#antes")} === "12 de agosto" && ${text("#depois")} === "5 de janeiro"`);
  await ok("sem rolagem lateral de manhã", await v.fits());
  await v.photo("2-manha");
  await challenge(v, "data");
  await v.close();
}

async function reduced() {
  const v = await open("sem animação", 1240, 800, { reduced: true });
  await v.waitFor(`${act(3)} && ${shown("#aviso")}`, 8000);
  await v.ok("a história já aparece no estado final", `${text("#depois")} === "38 lugares, R$ 60"`);
  await v.photo("1-final");
  await v.close();
}

try {
  await desktop();
  await phone();
  await reduced();
} catch (err) {
  console.error(err, problems);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  console.log(`\n${done} verificações ok. Imagens: ${out}`);
}
