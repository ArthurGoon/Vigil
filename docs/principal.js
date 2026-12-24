// A cena de abertura: marcar, dormir, acordar sabendo.
import { Cena, ceuClaro, escuridao } from "./ceu.js";
import { Vigil, abrirAviso, buscarAvisos, carregar, conectarCaneta, ligarExtensao, mostrar, noHorario, pegarCaneta, reinstalar, textosDentro } from "./produto.js";
import { SITES } from "./sites.js";
import { Risco, circular, contorno } from "./tinta.js";

const $ = (sel) => document.querySelector(sel);
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const parado = matchMedia("(prefers-reduced-motion: reduce)");
const toque = matchMedia("(pointer: coarse)");

const MIN = 60_000, HORA = 60 * MIN;
const INICIO = new Date().setHours(18, 0, 0, 0);
const MUDA_FORA = INICIO + 5 * HORA + 10 * MIN; // 23h10
const MUDA_DENTRO = INICIO + 9 * HORA + 42 * MIN; // 3h42
const AMANHECER = INICIO + 13 * HORA; // 7h
const INTERVALOS = [[5, "5 min"], [60, "1 hora"], [360, "6 horas"], [1440, "1 dia"]];

const horaDe = (t) => {
  const d = new Date(t);
  return d.getHours() + d.getMinutes() / 60;
};
const relogio = (t) => {
  const d = new Date(t);
  return `${d.getHours()}h${String(d.getMinutes()).padStart(2, "0")}`;
};
const demora = (ms) => {
  const m = Math.round(ms / MIN), h = Math.floor(m / 60);
  if (!h) return `${m} minutos`;
  return `${h} ${h === 1 ? "hora" : "horas"}${m % 60 ? ` e ${m % 60} min` : ""}`;
};

const cena = $("#cena");
const quadro = $("#site");
const lua = $("#lua");
const desenho = new Cena($("#fundo"), $("#frente"));
const risco = new Risco($("#risco"));

/** Cada recomeço ganha um número; o que ficou do anterior percebe e para. */
let sessao = 0;
const estado = { site: "show", ato: 1, vigil: null, watch: null, alvo: null, dentro: [], fora: null, noite: null, t: INICIO, clarao: 0, filme: false, arrastando: false };

// Atos

function irPara(ato) {
  if (estado.ato === ato) return;
  const palavras = [...document.querySelectorAll("#titulo span")];
  const antes = palavras.map((p) => p.getBoundingClientRect());
  estado.ato = ato;
  cena.dataset.ato = ato;
  for (const n of [1, 2, 3]) $(`#fala-${n}`).hidden = n !== ato;
  $("#ritmo").hidden = $("#outro").hidden = ato !== 3;
  $("#condicao").hidden = ato !== 1;
  if (ato !== 3) {
    $("#aviso").hidden = true;
    $("#aviso").style.visibility = "";
  }
  palavras.forEach((p, i) => {
    const agora = p.getBoundingClientRect();
    const escala = antes[i].height / agora.height;
    p.animate([{ transform: `translate(${antes[i].x - agora.x}px, ${antes[i].y - agora.y}px) scale(${escala})` }, { transform: "none" }], { duration: 700, easing: "cubic-bezier(.3,.7,.1,1)" });
  });
  $(`#fala-${ato}`).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, delay: 180, fill: "backwards" });
  botoes();
}

/** Um botão grande por ato, com o próximo passo. */
function botoes() {
  const b = $("#grande");
  const ficha = fichaDaCaneta();
  cena.classList.toggle("ficha", Boolean(ficha));
  b.disabled = false;
  if (estado.filme && estado.ato < 3) b.textContent = "Fazer eu mesmo";
  else if (estado.ato === 1) {
    const vigiar = ficha?.querySelector(".btn.primary");
    b.textContent = vigiar ? "Vigiar este trecho" : penaLigada() ? "Circule por mim" : "Pegar a caneta";
    b.disabled = Boolean(vigiar?.disabled);
  } else if (estado.ato === 2) b.textContent = "Pular para a manhã";
  else b.textContent = estado.filme ? "Agora você" : "Engane o vigia";
  $("#outro").textContent = estado.filme ? "Ver no painel" : "Marcar outro trecho";
}

$("#grande").addEventListener("click", () => {
  if (estado.filme) return comecar(estado.site);
  if (estado.ato === 1) {
    const vigiar = fichaDaCaneta()?.querySelector(".btn.primary");
    if (vigiar) vigiar.click();
    else if (penaLigada()) circularSozinho(sessao);
    else ligarPena();
  } else if (estado.ato === 2) estado.pular = true;
  else $("#desafio").scrollIntoView();
});
$("#outro").addEventListener("click", () => (estado.filme ? abrirPainel(`#/w/${estado.watch.id}`) : comecar(estado.site)));

// A caneta, dentro do site

const interfaceDaCaneta = () => quadro.contentDocument?.querySelector("vigil-ui")?.shadowRoot;
const fichaDaCaneta = () => interfaceDaCaneta()?.querySelector(".card");
const penaLigada = () => Boolean(interfaceDaCaneta()?.querySelector("canvas:not([style])"));

function retanguloDo(el) {
  const faixa = el.ownerDocument.createRange();
  faixa.selectNodeContents(el);
  const r = faixa.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
}

let traco = [];
function escutarCaneta() {
  const janela = quadro.contentWindow;
  const naPena = (e) => e.target.tagName === "VIGIL-UI" && penaLigada() && !e.composedPath().some((n) => n.tagName === "BUTTON");
  janela.addEventListener("pointerdown", (e) => {
    if (e.isTrusted && estado.filme) return assumir();
    if (naPena(e)) {
      traco = [{ x: e.clientX, y: e.clientY }];
      if (e.isTrusted) fantasma(null);
    } else if (e.isTrusted && toque.matches && estado.ato === 1 && !fichaDaCaneta()) ligarPena();
  }, true);
  janela.addEventListener("pointermove", (e) => traco.length && naPena(e) && e.buttons !== 0 && traco.push({ x: e.clientX, y: e.clientY }), true);
  janela.addEventListener("pointerup", () => setTimeout(prenderRisco), true);
}

/** A caneta do produto já decidiu qual é o trecho; o risco da pessoa fica preso a ele. */
function prenderRisco() {
  const achado = quadro.contentWindow.__vigilPen?.debug();
  if (!achado || traco.length < 4) return void (traco = []);
  estado.alvo = quadro.contentDocument.querySelector(achado.selectors[0]);
  // A ficha aberta muda a altura da janela no celular; o risco vale para a página de antes.
  cena.classList.remove("ficha");
  risco.prender(traco, retanguloDo(estado.alvo));
  botoes();
  traco = [];
  pintarRisco();
}

function pintarRisco() {
  if (!risco.existe || !estado.alvo) return null;
  return risco.desenhar(retanguloDo(estado.alvo));
}

/** Ajustes de espaço para a janela pequena da cena; o resto da ficha é o do produto. */
const AJUSTES = `
  .actions { position: sticky; bottom: 0; background: var(--bg); padding-top: 6px; }
  .body { padding-bottom: 10px; } .hint { top: 10px; }
  @media (max-height: 480px) { .help { display: none; } .body { gap: 11px; } }
  @media (max-width: 720px) { .card { max-height: 45%; } .hint { font-size: 14px; padding: 6px 6px 6px 12px; } }`;

function vigiarInterface() {
  const raiz = interfaceDaCaneta();
  if (!raiz || raiz.pronta) return;
  raiz.pronta = true;
  const estilo = quadro.contentDocument.createElement("style");
  estilo.textContent = AJUSTES;
  raiz.append(estilo);
  new MutationObserver(() => {
    if (estado.ato === 1 && !fichaDaCaneta() && !estado.salvando && risco.existe) {
      risco.soltar();
      estado.alvo = null;
    }
    botoes();
  }).observe(raiz.querySelector(".layer"), { childList: true, subtree: true, attributeFilter: ["disabled"] });
}

async function ligarPena() {
  await pegarCaneta();
  vigiarInterface();
  botoes();
}

/** O gesto, com os mesmos eventos que o mouse ou o dedo geram. */
async function circularSozinho(s, ms = 1100) {
  const doc = quadro.contentDocument;
  const canvas = interfaceDaCaneta()?.querySelector("canvas");
  if (!canvas) return;
  canvas.setPointerCapture = () => {}; // só aceita ponteiros de verdade
  const pts = circular(retanguloDo(doc.querySelector(SITES[estado.site].principal)));
  const mandar = (tipo, p) => canvas.dispatchEvent(new PointerEvent(tipo, { bubbles: true, composed: true, button: 0, buttons: 1, clientX: p.x, clientY: p.y }));
  for (let i = 0; i < pts.length; i++) {
    if (s !== sessao || !canvas.isConnected) return;
    mandar(i ? "pointermove" : "pointerdown", pts[i]);
    if (!parado.matches) await dorme(ms / pts.length);
  }
  mandar("pointerup", pts.at(-1));
}

/** Traço claro que mostra o gesto enquanto a pessoa não começa. */
let vezFantasma = 0;
async function fantasma(s) {
  const vez = ++vezFantasma;
  $("#fantasma").setAttribute("d", "");
  if (s === null || parado.matches) return;
  await dorme(900);
  while (vez === vezFantasma && s === sessao && estado.ato === 1) {
    if (penaLigada()) {
      const pts = circular(retanguloDo(quadro.contentDocument.querySelector(SITES[estado.site].principal)), 60);
      for (let i = 3; i <= pts.length; i += 1) {
        if (vez !== vezFantasma || !penaLigada()) break;
        $("#fantasma").setAttribute("d", contorno(pts.slice(0, i), 4));
        await dorme(16);
      }
      await dorme(900);
      if (vez === vezFantasma) $("#fantasma").setAttribute("d", "");
    }
    await dorme(900);
  }
}

// A noite

/** O que o dono do site já trocou nesta hora. */
function trocadosEm(t) {
  return new Set([...(t >= MUDA_FORA ? [estado.fora] : []), ...(t >= MUDA_DENTRO ? estado.dentro : [])]);
}

/** Todas as checagens da noite, no horário em que o agendador do produto as marcou. */
async function rodarNoite(vigil, watch, s) {
  const checagens = [];
  let fim = AMANHECER;
  while (s === sessao) {
    const hora = vigil.proxima();
    if (hora > fim && checagens.at(-1)?.hora >= MUDA_DENTRO) break;
    fim = Math.max(fim, hora);
    vigil.trocados = trocadosEm(hora);
    checagens.push(await vigil.conferir(watch.id, hora));
    if (checagens.length % 6 === 0) await dorme(0);
  }
  return { checagens, fim, aviso: checagens.find((c) => c.mudanca) ?? null, primeiraDepois: (t) => checagens.find((c) => c.hora >= t) };
}

/** Tempo da tela para cada parte da noite: devagar onde algo acontece. */
function ritmoDaNoite({ fim, aviso, primeiraDepois }) {
  const fora = primeiraDepois(MUDA_FORA).hora, dentro = primeiraDepois(MUDA_DENTRO).hora;
  const partes = [[MUDA_FORA, 2600], [Math.min(fora, MUDA_DENTRO), 1500], [MUDA_DENTRO, 1900], [dentro, 1700], [dentro, aviso ? 1200 : 300], [fim, fim > dentro ? 1700 : 0]];
  const quadros = [[0, INICIO]];
  let ms = 0;
  for (const [t, dura] of partes) quadros.push([(ms += dura), t]);
  return quadros;
}

function naParte(quadros, ms) {
  const i = quadros.findIndex(([m]) => m > ms);
  if (i < 0) return quadros.at(-1)[1];
  const [a, ta] = quadros[i - 1], [b, tb] = quadros[i];
  return ta + ((tb - ta) * (ms - a)) / (b - a);
}

async function dormir(velocidade = 1) {
  const s = sessao;
  estado.pular = false;
  irPara(2);
  desenharArco();
  estado.t = INICIO;
  estado.noite = await rodarNoite(estado.vigil, estado.watch, s);
  if (s !== sessao) return;
  desenharArco();
  const quadros = ritmoDaNoite(estado.noite);
  const total = quadros.at(-1)[0];
  const comeco = performance.now();
  if (!parado.matches) {
    for (;;) {
      const ms = (performance.now() - comeco) * velocidade;
      if (s !== sessao) return;
      if (estado.pular || ms >= total) break;
      irParaHora(naParte(quadros, ms));
      await new Promise(requestAnimationFrame);
    }
  }
  irParaHora(estado.noite.fim);
  acordar();
}

let feitas = 0;
function irParaHora(t) {
  estado.t = t;
  mostrar(quadro.contentDocument, estado.site, trocadosEm(t), !parado.matches);
  const agora = estado.noite.checagens.filter((c) => c.hora <= t).length;
  if (agora !== feitas) {
    if (agora > feitas) estado.clarao = 1;
    feitas = agora;
    document.querySelectorAll("#arco line").forEach((l, i) => l.classList.toggle("feita", i < agora));
    $("#arco .achou")?.toggleAttribute("hidden", !(t >= estado.noite.aviso.hora));
  }
  $("#arco .fora")?.toggleAttribute("hidden", t < MUDA_FORA);
  $("#relogio").textContent = relogio(t);
  $("#ronda").textContent = oQueHouve(t, agora);
}

function oQueHouve(t, n) {
  const { checagens, aviso, primeiraDepois } = estado.noite;
  if (!n) return `A cidade dorme. A primeira checagem é às ${relogio(checagens[0].hora)}.`;
  const fora = primeiraDepois(MUDA_FORA).hora, dentro = primeiraDepois(MUDA_DENTRO).hora;
  if (aviso && t >= aviso.hora) return `A checagem das ${relogio(aviso.hora)} viu a mudança e deixou um aviso para você.`;
  if (t >= dentro) return "O trecho mudou, mas não do jeito que você pediu para avisar.";
  if (t >= MUDA_DENTRO) return "Mudou dentro do seu círculo.";
  if (t >= MUDA_FORA && t < fora) return "O site mudou longe do seu círculo.";
  if (t >= fora && t < fora + 70 * MIN) return `Checagem das ${relogio(fora)}: seu trecho está igual. Pode dormir.`;
  return `${n} ${n === 1 ? "checagem" : "checagens"}. Tudo igual.`;
}

async function acordar() {
  const { checagens, aviso } = estado.noite;
  const antes = $("#antes"), depois = $("#depois");
  const contagem = `${checagens.length} ${checagens.length === 1 ? "checagem" : "checagens"}`;
  antes.classList.remove("semrisco");
  if (aviso) {
    const { kind, beforeText, afterText, summary } = aviso.mudanca;
    antes.hidden = kind !== "changed";
    antes.textContent = beforeText;
    depois.textContent = kind === "changed" ? afterText : summary;
    $("#resumo").textContent = `O site mudou às ${relogio(MUDA_DENTRO)}. Você soube ${demora(aviso.hora - MUDA_DENTRO)} depois, com ${contagem} e 1 aviso.`;
  } else {
    antes.hidden = true;
    depois.textContent = "Nenhum aviso.";
    $("#resumo").textContent = `Foram ${contagem}. O site mudou, mas nada do jeito que você pediu para avisar.`;
  }
  $("#fala-3").classList.toggle("longo", antes.textContent.length > 24 || depois.textContent.length > 26);
  for (const r of document.querySelectorAll("#ritmo input")) r.checked = Number(r.value) === estado.watch.intervalMinutes;
  irPara(3);
  ligarLua();
  await buscarAvisos();
  if (!estado.filme) dispatchEvent(new CustomEvent("trecho", { detail: { site: estado.site, seletor: estado.watch.cssSelector, risco } }));
}

function avisar({ id, title, message, contextMessage }) {
  const caixa = $("#aviso");
  caixa.innerHTML = '<button><img src="painel/favicon.svg" alt="" /><strong></strong><span></span><small></small></button>';
  caixa.querySelector("strong").textContent = title;
  caixa.querySelector("span").textContent = message;
  caixa.querySelector("small").append(contextMessage ?? "", document.createElement("u"));
  caixa.querySelector("u").textContent = "abrir no painel";
  caixa.querySelector("button").onclick = () => abrirAviso(id);
  caixa.hidden = false;
}

function abrirPainel(hash) {
  const painel = $("#painel iframe");
  painel.src = "about:blank";
  painel.contentWindow.location.replace(new URL(`painel/${hash || "#/"}`, location.href));
  $("#painel").showModal();
}

for (const [min, nome] of INTERVALOS) $("#ritmo").insertAdjacentHTML("beforeend", `<label><input type="radio" name="ritmo" value="${min}" /><span>${nome}</span></label>`);

/** Mesmo trecho, outra frequência: a noite recomeça e a demora para saber muda. */
$("#ritmo").addEventListener("change", async (e) => {
  const s = ++sessao;
  const { url, label, cssSelector, targetText, monitorMode } = estado.watch;
  estado.vigil.demo.stop();
  estado.vigil = new Vigil(estado.site);
  estado.t = INICIO;
  await reinstalar();
  const { watch } = await noHorario(INICIO, () => estado.vigil.api("/watches", "POST", { url, label, cssSelector, targetText, monitorMode, intervalMinutes: Number(e.target.value) }));
  if (s !== sessao) return;
  estado.watch = watch;
  dormir(2.6);
});

// O arco do tempo e a lua

function noArco(t) {
  const { W, topo, base, margem } = estado.arco;
  const u = (t - INICIO) / ((estado.noite?.fim ?? AMANHECER) - INICIO);
  const y = (v) => base - (base - topo) * (1 - (2 * v - 1) ** 2);
  return { x: margem + (W - margem * 2) * u, y: y(u), inclina: Math.atan2(y(u + 0.01) - y(u - 0.01), (W - margem * 2) * 0.02) };
}

function desenharArco() {
  const W = cena.clientWidth, celular = W <= 860;
  estado.arco = celular ? { W, topo: 66, base: 88, margem: 34 } : { W, topo: 50, base: 116, margem: Math.max(68, W * 0.05) };
  const fim = estado.noite?.fim ?? AMANHECER;
  const pontos = Array.from({ length: 61 }, (_, i) => noArco(INICIO + ((fim - INICIO) * i) / 60));
  let html = `<path d="M${pontos.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("L")}" />`;
  const { checagens = [], aviso = null } = estado.noite ?? {};
  const muitas = checagens.length > 30;
  const tam = muitas ? 4 : celular ? 5 : 8;
  checagens.forEach(({ hora }) => {
    const { x, y, inclina } = noArco(hora);
    const dx = -Math.sin(inclina) * tam, dy = Math.cos(inclina) * tam;
    html += `<line x1="${x - dx}" y1="${y - dy}" x2="${x + dx}" y2="${y + dy}" ${muitas ? 'style="stroke-width:1.3"' : ""} />`;
  });
  const passo = (fim > AMANHECER ? 6 : celular ? 6 : 3) * HORA;
  const perto = (t) => aviso && Math.abs(t - aviso.hora) < (celular ? 2.6 : 1.3) * HORA;
  for (let t = INICIO + passo; t < fim; t += passo) {
    if (perto(t)) continue;
    const { x, y } = noArco(t);
    html += `<text x="${x}" y="${y + 32}">${new Date(t).getHours()}h</text>`;
  }
  if (estado.noite) {
    const f = noArco(MUDA_FORA);
    html += `<g class="fora" hidden><circle cx="${f.x}" cy="${f.y}" r="5" /></g>`;
    if (aviso) {
      const { x, y } = noArco(aviso.hora);
      html += `<g class="achou" hidden><circle cx="${x}" cy="${y}" r="9" /><text ${aviso.hora > fim - HORA ? `x="${x - 58}" y="${y - 24}"` : `x="${x}" y="${y + 32}"`}>${relogio(aviso.hora)}</text></g>`;
    }
  }
  $("#arco").innerHTML = html;
  feitas = 0;
}

function ligarLua() {
  lua.setAttribute("role", "slider");
  lua.tabIndex = 0;
  lua.classList.toggle("nova", !estado.arrastou);
  narrarLua();
}
function desligarLua() {
  lua.removeAttribute("role");
  lua.tabIndex = -1;
  lua.classList.remove("nova");
}
function narrarLua() {
  const { checagens } = estado.noite;
  lua.setAttribute("aria-valuemin", 0);
  lua.setAttribute("aria-valuemax", checagens.length);
  lua.setAttribute("aria-valuenow", feitas);
  lua.setAttribute("aria-valuetext", `${relogio(estado.t)}. ${oQueHouve(estado.t, feitas)}`);
}

function reverNoite(t) {
  estado.arrastou = true;
  lua.classList.remove("nova");
  irParaHora(Math.min(estado.noite.fim, Math.max(INICIO, t)));
  const fim = estado.t >= estado.noite.fim;
  $("#fala-2").hidden = fim;
  $("#fala-3").hidden = !fim;
  $("#aviso").style.visibility = estado.noite.aviso && estado.t >= estado.noite.aviso.hora ? "" : "hidden";
  narrarLua();
}

lua.addEventListener("pointerdown", (e) => {
  if (estado.ato !== 3) return;
  e.preventDefault();
  lua.setPointerCapture(e.pointerId);
  estado.arrastando = true;
});
lua.addEventListener("pointermove", (e) => {
  if (!estado.arrastando) return;
  const { W, margem } = estado.arco;
  const u = (e.clientX - cena.getBoundingClientRect().x - margem) / (W - margem * 2);
  reverNoite(INICIO + u * (estado.noite.fim - INICIO));
});
for (const nome of ["pointerup", "pointercancel"]) lua.addEventListener(nome, () => (estado.arrastando = false));
lua.addEventListener("keydown", (e) => {
  if (estado.ato !== 3) return;
  const { checagens, fim } = estado.noite;
  const horas = [INICIO, ...checagens.map((c) => c.hora), fim];
  const passo = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  const alvo = e.key === "Home" ? INICIO : e.key === "End" ? fim : passo > 0 ? horas.find((h) => h > estado.t) : passo < 0 ? horas.findLast((h) => h < estado.t) : undefined;
  if (alvo === undefined) return;
  e.preventDefault();
  reverNoite(alvo);
});

// Quadro a quadro

let medida = "", ultimo = 0, visivel = true;
new IntersectionObserver(([e]) => (visivel = e.isIntersecting)).observe(cena);

function quadroAQuadro(agora) {
  requestAnimationFrame(quadroAQuadro);
  if (!visivel || !estado.pronto) return;
  const W = cena.clientWidth, H = cena.clientHeight;
  const area = cena.getBoundingClientRect(), j = $("#janela").getBoundingClientRect(), v = quadro.getBoundingClientRect();
  const nova = [W, H, j.width, j.height, j.y - area.y].map(Math.round).join();
  if (nova !== medida) {
    medida = nova;
    const chao = Number.parseFloat(getComputedStyle(cena).gridTemplateRows.split(" ").at(-1));
    desenho.medir(W, H, chao, { x: j.x - area.x, w: j.width, b: j.bottom - area.y });
    const antes = feitas;
    desenharArco();
    if (estado.noite) irParaHora(estado.t), (estado.clarao = 0), (feitas = antes);
  }
  estado.clarao *= Math.exp(-(agora - ultimo) / 260);
  ultimo = agora;
  const hora = horaDe(estado.t);
  const olho = noArco(estado.t);
  lua.style.transform = `translate(${olho.x}px, ${olho.y}px) scale(${1 + estado.clarao * 0.16})`;
  const caixa = pintarRisco();
  const foco = caixa && { x: caixa.x + v.x - area.x - 14, y: caixa.y + v.y - area.y - 10, w: caixa.w + 28, h: caixa.h + 20 };
  desenho.desenhar({ hora, lua: olho, foco, clarao: estado.clarao, agora });
  cena.classList.toggle("claro", ceuClaro(hora));
  const sombra = $("#penumbra");
  sombra.style.opacity = estado.ato === 1 ? 0 : escuridao(hora) * (0.86 - estado.clarao * 0.1);
  if (foco) {
    const cx = foco.x + foco.w / 2 - (j.x - area.x), cy = foco.y + foco.h / 2 - (j.y - area.y);
    sombra.style.maskImage = `radial-gradient(${foco.w * 0.62}px ${foco.h * 0.66}px at ${cx}px ${cy}px, transparent 72%, #000 100%)`;
  }
}

// Começo e recomeço

/** O primeiro site já vem no HTML, para aparecer antes dos scripts. */
let jaCarregado = quadro.contentDocument?.readyState === "complete" && quadro.contentDocument.URL !== "about:blank";
quadro.addEventListener("load", () => (jaCarregado = true), { once: true });

async function abrirSite(id) {
  estado.site = id;
  for (const b of document.querySelectorAll(".abas button")) b.setAttribute("aria-pressed", String(b.dataset.site === id));
  const { hostname, pathname } = new URL(SITES[id].endereco);
  $("#endereco").textContent = hostname + pathname;
  await carregar(id);
  if (!estado.usado && !jaCarregado) await new Promise((fim) => quadro.addEventListener("load", fim, { once: true }));
  if (estado.usado || id !== "show") {
    await new Promise((fim) => {
      quadro.addEventListener("load", fim, { once: true });
      quadro.src = SITES[id].arquivo;
    });
  }
  estado.usado = true;
  await quadro.contentDocument.fonts.ready;
  conectarCaneta();
  escutarCaneta();
}

async function comecar(id, { filme = false } = {}) {
  const s = ++sessao;
  risco.soltar();
  fantasma(null);
  desligarLua();
  estado.vigil?.demo.stop();
  Object.assign(estado, { filme, noite: null, watch: null, alvo: null, t: INICIO, salvando: false, vigil: new Vigil(id) });
  irPara(1);
  desenharArco();
  estado.pronto = true;
  await reinstalar();
  await abrirSite(id);
  if (s !== sessao) return;
  if (filme || !toque.matches) await ligarPena();
  botoes();
  if (!filme) fantasma(s);
  return s;
}

/** A pessoa tocou no site durante a abertura: a caneta é dela. */
function assumir() {
  if (estado.ato === 1 && penaLigada()) {
    sessao++;
    estado.filme = false;
    risco.soltar();
    botoes();
  } else comecar(estado.site);
}

/** A noite inteira uma vez, sozinha, para quem acabou de chegar. */
async function abertura() {
  const s = await comecar("show", { filme: true });
  await dorme(parado.matches ? 0 : 900);
  await circularSozinho(s);
  for (let i = 0; i < 60 && s === sessao && !fichaDaCaneta()?.querySelector(".btn.primary:not([disabled])"); i++) await dorme(50);
  await dorme(parado.matches ? 0 : 1100);
  if (s === sessao) fichaDaCaneta()?.querySelector(".btn.primary")?.click();
}

for (const [id, { aba }] of Object.entries(SITES)) {
  const b = document.createElement("button");
  b.dataset.site = id;
  b.textContent = aba;
  b.addEventListener("click", () => comecar(id));
  $(".abas").append(b);
}

await ligarExtensao({
  quadro,
  vigil: () => estado.vigil,
  hora: () => estado.t,
  aviso: avisar,
  painel: abrirPainel,
  async salvo(watch) {
    const s = sessao;
    estado.salvando = true;
    estado.watch = watch;
    const doc = quadro.contentDocument;
    if (watch.cssSelector) estado.alvo = doc.querySelector(watch.cssSelector);
    estado.dentro = textosDentro(doc, estado.site, watch);
    const { fora, textos } = SITES[estado.site];
    estado.fora = estado.dentro.includes(fora) ? Object.keys(textos).find((sel) => !estado.dentro.includes(sel)) : fora;
    await dorme(parado.matches ? 0 : 700);
    if (s !== sessao) return;
    fichaDaCaneta()?.querySelector(".btn.ghost")?.click();
    dormir(estado.filme ? 1.35 : 1);
  },
});
requestAnimationFrame(quadroAQuadro);
abertura();
