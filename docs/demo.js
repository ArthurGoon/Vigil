// Liga as peças reais do Vigil dentro desta página: a API (vigil.js), a extensão
// (extensao.js), a caneta (caneta.js) e o painel (painel/). O que falta fora do
// Chrome, como avisos e abas, é substituído aqui pelo mínimo.
import { createDemo } from "./vigil.js";

const $ = (sel) => document.querySelector(sel);
const pageFrame = $("#page");
const panelFrame = $("#panel");
const pageUrl = new URL("evento.html", location.href).href;
const original = await (await fetch(pageUrl)).text();

// O site de exemplo e o que o "dono" pode mudar nele

const EDITS = {
  time: (html) => html.replace(">19h<", ">20h30<"),
  tickets: (html) => html.replace("Ingressos esgotados", "Ingressos à venda: lote extra"),
  notice: (html) => html.replace("<main>", '<div class="notice">Domingo tem oficina gratuita de roteiro.</div><main>'),
};
const active = new Set();
const siteHtml = () => Object.entries(EDITS).reduce((html, [name, edit]) => (active.has(name) ? edit(html) : html), original);

const demo = createDemo(async (url) => {
  if (url.replace(/#.*$/, "") !== pageUrl) throw new Error("Nesta demonstração só existe a página do evento");
  if (active.has("down")) throw new Error("A página respondeu HTTP 503");
  return { html: siteHtml(), httpStatus: 200, finalUrl: pageUrl };
});

const api = async (path, method = "GET") => (await demo.request(`/api${path}`, { method })).json();

function drawSite() {
  const html = active.has("down") ? "<body><main><h1>503</h1><p>Serviço indisponível. Tente mais tarde.</p></main></body>" : siteHtml();
  const doc = pageFrame.contentDocument;
  doc.body.replaceWith(doc.importNode(new DOMParser().parseFromString(html, "text/html").body, true));
}

// O pedaço da API do Chrome que a extensão usa

const listeners = {};
const event = (name) => ({ addListener: (fn) => (listeners[name] = fn), removeListener: () => {} });
const storage = {};
let penListener = null;

const showPanel = (url) => {
  const hash = new URL(url).hash || "#/";
  panelFrame.contentWindow.location.hash = hash;
  if (hash !== "#/") revealHistory();
  panelFrame.parentElement.scrollIntoView({ behavior: "smooth", block: "nearest" });
};

window.demoChrome = {
  alarms: { create() {}, onAlarm: event("alarm") },
  commands: { onCommand: event("command") },
  contextMenus: { removeAll: (done) => done(), create() {}, onClicked: event("menu") },
  action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
  runtime: { onInstalled: event("installed"), onStartup: event("startup"), onMessage: event("message") },
  storage: {
    local: {
      get: async (key) => ({ [key]: storage[key] }),
      set: async (values) => void Object.assign(storage, values),
      remove: async (key) => void delete storage[key],
    },
  },
  tabs: {
    get: async (id) => ({ id, url: pageUrl }),
    create: async ({ url }) => showPanel(url),
    sendMessage: async (_id, message) => penListener(message, null, () => {}),
  },
  scripting: {
    executeScript: () =>
      new Promise((done, fail) => {
        const script = pageFrame.contentDocument.createElement("script");
        script.src = new URL("caneta.js", location.href).href;
        script.onload = done;
        script.onerror = fail;
        pageFrame.contentDocument.head.append(script);
      }),
  },
  notifications: { create: notify, clear() {}, onClicked: event("notice") },
};
window.demoFetch = (url, init) => demo.request(new URL(url).pathname + new URL(url).search, init);
window.vigilDemo = { request: demo.request, pageUrl };

await import("./extensao.js");
listeners.installed();
panelFrame.src = "painel/";

/** O que a caneta enxerga do Chrome: mandar mensagem para a extensão e receber a ordem de abrir. */
function connectPen() {
  pageFrame.contentWindow.demoChrome = {
    runtime: {
      id: "demo",
      getURL: (path) => new URL(`painel/${path}`, location.href).href,
      sendMessage: (message, reply) =>
        void listeners.message(message, null, (response) => {
          reply(response);
          if (message.type === "vigil:save" && response.ok) afterSave();
        }),
      onMessage: { addListener: (fn) => (penListener = fn), removeListener() {} },
    },
  };
}

// Avisos

function notify(id, { title, message, contextMessage }) {
  const card = document.createElement("div");
  card.className = "notice";
  card.innerHTML =
    '<img src="painel/favicon.svg" alt="" /><button class="open"><strong></strong><span></span><em>Ver o antes e o depois</em></button><button class="close" aria-label="Fechar aviso">×</button>';
  card.querySelector("strong").textContent = title;
  card.querySelector("span").textContent = message;
  card.title = contextMessage ?? "";
  card.querySelector(".open").onclick = () => {
    card.remove();
    listeners.notice(id);
  };
  card.querySelector(".close").onclick = () => card.remove();
  $("#notices").prepend(card);
  while ($("#notices").children.length > 3) $("#notices").lastChild.remove();
  setTimeout(() => card.remove(), 15_000);
}

// Roteiro

const say = (text) => ($("#status").textContent = text);

function step(current) {
  for (const n of [1, 2, 3]) $(`#step-${n}`).className = n < current ? "done" : n === current ? "now" : "";
}

/** Rola o painel (e só ele) até o histórico, assim que ele aparecer com a novidade. */
async function revealHistory() {
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 100));
    const doc = panelFrame.contentDocument;
    const section = doc.querySelector(".timeline")?.closest(".section");
    if (section && i > 2) return doc.scrollingElement.scrollTo({ top: section.offsetTop - 24, behavior: "smooth" });
  }
}

const refreshPanel = () => panelFrame.contentWindow.dispatchEvent(new Event("hashchange"));

function afterSave() {
  for (const button of document.querySelectorAll("#edits button")) button.disabled = false;
  if (!$("#step-3").className) step(2);
  if (innerWidth <= 860) $("#step-2").scrollIntoView({ behavior: "smooth", block: "start" });
  say("Alerta criado. A primeira leitura vira a referência. Agora mude a página.");
  setTimeout(refreshPanel, 50);
}

const openPen = () => window.vigilStartPen(1);

$("#pen").addEventListener("click", async () => {
  await openPen();
  pageFrame.parentElement.scrollIntoView({ behavior: "smooth", block: "nearest" });
});

/** Desenha em volta do horário com os mesmos eventos que o mouse ou o dedo geram. */
$("#show").addEventListener("click", async () => {
  if (active.has("down")) return say("O site está fora do ar. Desligue essa alteração para marcar um trecho.");
  await openPen();
  const doc = pageFrame.contentDocument;
  const canvas = doc.querySelector("vigil-ui").shadowRoot.querySelector("canvas");
  canvas.setPointerCapture = () => {}; // só aceita ponteiros de verdade
  const range = doc.createRange();
  range.selectNodeContents(doc.querySelector(".time"));
  const box = range.getBoundingClientRect();
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    if (!canvas.isConnected) return;
    const angle = (i / steps) * Math.PI * 2 - Math.PI / 2;
    const init = {
      bubbles: true,
      button: 0,
      clientX: box.x + box.width / 2 + (box.width / 2 + 16) * Math.cos(angle),
      clientY: box.y + box.height / 2 + (box.height / 2 + 6) * Math.sin(angle),
    };
    canvas.dispatchEvent(new PointerEvent(i === 0 ? "pointerdown" : "pointermove", init));
    if (i === steps) canvas.dispatchEvent(new PointerEvent("pointerup", init));
    await new Promise((r) => setTimeout(r, 16));
  }
  pageFrame.parentElement.scrollIntoView({ behavior: "smooth", block: "nearest" });
});

let checking = Promise.resolve();

$("#edits").addEventListener("click", (e) => {
  const name = e.target.closest("[data-edit]")?.dataset.edit;
  if (!name) return;
  if (!active.delete(name)) active.add(name);
  e.target.setAttribute("aria-pressed", String(active.has(name)));
  drawSite();
  checking = checking.then(checkAll);
});

/** O agendador faria isto no próximo horário; aqui a conferência é adiantada. */
async function checkAll() {
  const { watches } = await api("/watches");
  const running = watches.filter((w) => w.isActive);
  if (!running.length) return say(watches.length ? "Os alertas estão pausados, então nada foi conferido." : "Nenhum alerta ativo. Marque um trecho para continuar.");
  const results = [];
  for (const w of running) results.push(await api(`/watches/${w.id}/check`, "POST"));
  await window.vigilPoll();
  refreshPanel();
  const changed = results.filter((r) => r.check?.change).length;
  if (changed) {
    revealHistory();
    step(3);
    say(changed === 1 ? "O trecho mudou e o aviso chegou. Clique nele para ver o antes e o depois." : `${changed} trechos mudaram. Clique em um aviso para ver o antes e o depois.`);
  } else if (results.some((r) => r.check?.status === "error")) {
    say("O site não respondeu. O painel mostra o erro e não confunde isso com uma mudança.");
  } else {
    say("A página foi conferida. O trecho marcado continua igual, então não há aviso.");
  }
}

function ready() {
  connectPen();
  drawSite();
  $("#pen").disabled = $("#show").disabled = false;
}
if (pageFrame.contentDocument?.readyState === "complete" && pageFrame.contentWindow.location.href !== "about:blank") ready();
else pageFrame.addEventListener("load", ready, { once: true });
