// A cena de abertura: marcar, dormir, acordar sabendo.
import { Cena, ceuClaro, escuridao } from "./ceu.js";
import { Vigil, abrirAviso, buscarAvisos, carregar, conectarCaneta, ligarExtensao, mostrar, noHorario, pegarCaneta, reinstalar, textosDentro } from "./produto.js";
import { SITES } from "./sites.js";
import { Risco, circular, contorno, cruza, limites, temSalto } from "./tinta.js";

const $ = (sel) => document.querySelector(sel);
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const parado = matchMedia("(prefers-reduced-motion: reduce)");

/** Celular deitado: texto e site lado a lado, com o arco mais baixo. */
const DEITADO = matchMedia("(min-width: 641px) and (max-width: 860px) and (max-height: 480px)");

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
const estado = { site: "show", ato: 1, vigil: null, watch: null, alvo: null, dentro: [], fora: null, noite: null, t: INICIO, clarao: 0, sobe: 0, filme: false, arrastando: false };

// Atos

function irPara(ato) {
  if (estado.ato === ato) return;
  estado.ato = ato;
  cena.dataset.ato = ato;
  realcar(ato);
  for (const n of [1, 2, 3]) $(`#fala-${n}`).hidden = n !== ato;
  $("#ritmo").hidden = $("#outro").hidden = ato !== 3;
  if (ato !== 3) {
    $("#aviso").hidden = true;
    $("#aviso").style.visibility = "";
  }
  const entra = { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" };
  $("#titulo").animate([{ opacity: 0 }, { opacity: 1 }], entra);
  $(`#fala-${ato}`).animate([{ opacity: 0, transform: "translateY(18px)" }, { opacity: 1, transform: "none" }], { ...entra, delay: 160 });
  botoes();
}

/** Marque, durma ou acorde: a parte da frase que vale agora. */
const realcar = (ato) => document.querySelectorAll("#titulo span").forEach((p) => p.classList.toggle("agora", p.dataset.ato === String(ato)));

/** Um botão grande por ato, com o próximo passo. */
function botoes() {
  const b = $("#grande");
  const ficha = fichaDaCaneta();
  cena.classList.toggle("ficha", Boolean(ficha));
  const conferindo = Boolean(ficha) && !estado.filme && estado.ato === 1;
  b.hidden = $("#convite").hidden = conferindo;
  $("#explica").hidden = !conferindo;
  $("#exemplo").hidden = !(estado.filme && estado.ato === 2);
  if (estado.filme && estado.ato < 3) b.textContent = estado.ato === 1 ? "Testar agora" : "Quero circular";
  else if (estado.ato === 1) b.textContent = penaLigada() ? "Circule por mim" : "Pegar a caneta"; else if (estado.ato === 2) b.textContent = "Pular para a manhã";
  else b.textContent = estado.filme ? "Agora você" : "Engane o vigia";
  $("#outro").textContent = estado.filme ? "Ver no painel" : "Marcar outro trecho";
}

$("#grande").addEventListener("click", () => {
  if (estado.filme) return comecar(estado.site);
  if (estado.ato === 1) {
    if (penaLigada()) circularSozinho(sessao);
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
  const linhas = new Set([...faixa.getClientRects()].map((l) => Math.round(l.bottom / 8))).size;
  return { x: r.x, y: r.y, w: r.width, h: r.height, linhas };
}

/** O navegador junta vários movimentos em um aviso só; aqui voltam todos. */
const juntos = (e) => {
  const partes = e.getCoalescedEvents?.() ?? [];
  return partes.length ? partes : [e];
};

let traco = [];
function escutarCaneta() {
  const janela = quadro.contentWindow;
  const naPena = (e) => e.target.tagName === "VIGIL-UI" && penaLigada() && !e.composedPath().some((n) => n.tagName === "BUTTON");
  janela.addEventListener("pointerdown", (e) => {
    if (!naPena(e)) return;
    traco = [{ x: e.clientX, y: e.clientY }];
    if (e.isTrusted) fantasma(null);
  }, true);
  janela.addEventListener("pointermove", (e) => traco.length && naPena(e) && e.buttons !== 0 && traco.push(...juntos(e).map((p) => ({ x: p.clientX, y: p.clientY }))), true);
  janela.addEventListener("pointerup", () => setTimeout(prenderRisco), true);
}

// O gesto que começa antes da caneta

/** Enquanto a caneta não está pronta, ou o exemplo está passando, a folha guarda o traço desde o aperto e depois o entrega à caneta. */
const folha = $("#folha");
let gesto = null;
const pontoDe = (e) => {
  const area = quadro.getBoundingClientRect();
  return { x: e.clientX - area.x, y: e.clientY - area.y };
};
const lugarDoPrincipal = () => {
  const el = quadro.contentDocument?.querySelector(SITES[estado.site].principal);
  if (!el) return null;
  const { x, y } = retanguloDo(el), area = quadro.getBoundingClientRect();
  return { x, y, tela: { x: area.x + x, y: area.y + y } };
};

folha.addEventListener("pointerdown", (e) => {
  if (e.button !== 0 || !e.isPrimary || gesto) return;
  gesto = { id: e.pointerId, pts: [pontoDe(e)], minimo: e.pointerType === "touch" ? 24 : 6 };
  folha.setPointerCapture(e.pointerId);
});
folha.addEventListener("pointermove", (e) => {
  if (e.pointerId !== gesto?.id || gesto.solto) return;
  gesto.pts.push(...juntos(e).map(pontoDe));
  const { w, h } = limites(gesto.pts);
  if (!gesto.valendo && Math.max(w, h) > gesto.minimo) tomarACaneta();
});
folha.addEventListener("pointerup", (e) => e.pointerId === gesto?.id && !gesto.solto && entregarGesto());
folha.addEventListener("pointercancel", (e) => {
  if (e.pointerId !== gesto?.id || gesto.solto) return;
  // O dedo estava rolando a página: o exemplo continua.
  if (!gesto.valendo) return void (gesto = null);
  gesto.pts = [];
  entregarGesto();
});

/** O exemplo para onde está, sem mexer no lugar das coisas enquanto a mão desenha. */
function tomarACaneta() {
  gesto.valendo = true;
  fantasma(null);
  if (!estado.filme) return;
  sessao++;
  gesto.recomecar = true;
  estado.vigil?.demo.stop();
  risco.soltar();
  desligarLua();
  Object.assign(estado, { noite: null, alvo: null, t: INICIO });
  const antes = lugarDoPrincipal();
  irPara(1);
  desenharArco();
  if (quadro.contentDocument?.body) mostrar(quadro.contentDocument, estado.site, new Set(), false);
  const lugar = (gesto.lugar = lugarDoPrincipal());
  if (!antes || !lugar) return;
  // No celular o texto de cima muda de altura; a janela só anda depois do gesto.
  gesto.desvio = `${antes.tela.x - lugar.tela.x}px ${antes.tela.y - lugar.tela.y}px`;
  $("#janela").style.translate = gesto.desvio;
  gesto.pts = gesto.pts.map((p) => ({ x: p.x + lugar.x - antes.x, y: p.y + lugar.y - antes.y }));
}

async function entregarGesto() {
  const g = gesto;
  g.solto = true;
  if (!g.valendo) tomarACaneta();
  if (g.recomecar || !(estado.abrindo || penaLigada())) await comecar(estado.site);
  const s = sessao;
  for (let i = 0; i < 100 && s === sessao && !penaLigada(); i++) await dorme(20);
  const { w, h } = limites(g.pts.length ? g.pts : [{ x: 0, y: 0 }]);
  const canvas = interfaceDaCaneta()?.querySelector("canvas:not([style])");
  gesto = null;
  $("#risco").setAttribute("d", "");
  $("#janela").style.translate = "";
  if (g.desvio && !parado.matches) $("#janela").animate([{ translate: g.desvio }, { translate: "0 0" }], { duration: 220, easing: "ease-out" });
  if (s !== sessao || !canvas || g.pts.length < 4 || Math.max(w, h) < 16) return;
  fantasma(null);
  // No celular o site pode ter descido um pouco quando a ficha do exemplo saiu.
  const agora = g.lugar && lugarDoPrincipal();
  const dx = agora ? agora.x - g.lugar.x : 0, dy = agora ? agora.y - g.lugar.y : 0;
  const pts = g.pts.map((p) => ({ x: p.x + dx, y: p.y + dy }));
  pts.forEach((p, i) => riscarNa(canvas, i ? "pointermove" : "pointerdown", p));
  riscarNa(canvas, "pointerup", pts.at(-1));
}

/** A caneta do produto já decidiu qual é o trecho; o risco da pessoa fica preso a ele. */
function prenderRisco() {
  const achado = quadro.contentWindow.__vigilPen?.debug();
  if (!achado || traco.length < 4) return void (traco = []);
  estado.alvo = trechoDaCaneta();
  // A ficha aberta muda a altura da janela no celular; o risco vale para a página de antes.
  cena.classList.remove("ficha");
  const r = retanguloDo(estado.alvo);
  estado.ajustado = !abraca(traco, r);
  if (!estado.ajustado) risco.prender(traco, r);
  else circularTrecho();
  botoes();
  traco = [];
  pintarRisco();
}

function trechoDaCaneta() {
  const seletor = quadro.contentWindow.__vigilPen?.debug()?.selectors[0];
  if (seletor) estado.seletor = seletor;
  return seletor ? quadro.contentDocument.querySelector(seletor) : null;
}

/** O traço da pessoa fica se der a volta no trecho sem cruzar o texto; senão, dá lugar a um círculo ajustado. */
function abraca(pts, r) {
  const b = limites(pts);
  const angulos = pts.map((p) => Math.atan2(p.y - r.y - r.h / 2, p.x - r.x - r.w / 2));
  const volta = angulos.slice(1).reduce((soma, a, i) => soma + Math.atan2(Math.sin(a - angulos[i]), Math.cos(a - angulos[i])), 0);
  const miolo = { x: r.x + 3, y: r.y + r.h * 0.16, w: r.w - 6, h: r.h * 0.68 };
  if (Math.abs(volta) < 5 || temSalto(pts) || cruza(pts, miolo)) return false;
  const folgas = [r.x - b.x, b.x + b.w - r.x - r.w, (r.y - b.y) * 1.5, (b.y + b.h - r.y - r.h) * 1.5];
  return folgas.every((f) => f > -9 && f < 62);
}

function circularTrecho(surge = true) {
  estado.ajustado = true;
  const r = retanguloDo(estado.alvo);
  const doc = quadro.contentDocument, { clientWidth: w, clientHeight: h } = doc.documentElement;
  // Quem marca a faixa do alto não fica preso abaixo dela.
  const faixa = doc.querySelector(".faixa").getBoundingClientRect().bottom;
  risco.prender(circular(r, { topo: r.y < faixa ? 0 : faixa, w, h }), r);
  estado.papel = h;
  if (surge) $("#risco").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260 });
}

/** A tinta está no papel, então fica atrás da ficha. */
function recortarTinta(ficha) {
  const f = ficha?.getBoundingClientRect();
  const recorte = f ? `path(evenodd, "M-20-20H4000V4000H-20ZM${f.left} ${f.top}H${f.right}V${f.bottom}H${f.left}Z")` : "";
  if (recorte === estado.recorte) return;
  estado.recorte = recorte;
  $("#risco").ownerSVGElement.style.clipPath = recorte;
}

/** No celular a ficha sobe por baixo; o site sobe junto para o trecho continuar à vista. */
function subirSite() {
  const doc = quadro.contentDocument, ficha = fichaDaCaneta();
  recortarTinta(gesto ? null : ficha);
  if (gesto) return; // nada sai do lugar com a mão no papel
  if (!doc?.body) return; // trocando de site
  let quanto = 0;
  if (ficha && estado.alvo && doc.documentElement.clientWidth <= 720) {
    const topo = doc.documentElement.clientHeight - 12 - ficha.offsetHeight;
    const r = retanguloDo(estado.alvo);
    quanto = Math.max(0, Math.min(r.y + r.h + 26 - topo, r.y - 20) + estado.sobe);
  }
  if (quanto === estado.sobe) return;
  estado.sobe = Math.abs(quanto - estado.sobe) < 0.5 || parado.matches ? quanto : estado.sobe + (quanto - estado.sobe) * 0.22;
  doc.body.style.translate = `0 ${-estado.sobe}px`;
}

function pintarRisco() {
  if (gesto?.valendo) {
    $("#risco").setAttribute("d", contorno(gesto.pts));
    return null;
  }
  if (!risco.existe || !estado.alvo) return null;
  const r = retanguloDo(estado.alvo);
  // O contorno de um bloco grande acompanha a janela do site.
  if (estado.ajustado && r.linhas > 1 && !estado.sobe && estado.papel !== quadro.contentDocument.documentElement.clientHeight) circularTrecho(false);
  return risco.desenhar(r);
}

/** Ajustes de espaço para a janela pequena da cena; o resto da ficha é o do produto. */
const AJUSTES = `
  .hint { top: auto; bottom: 14px; left: auto; right: 14px; transform: none; animation: none; }
  :host([data-filme]) .hint, .hl, canvas[style] { display: none; }
  @media (pointer: coarse) { .hint button { font-size: 0; } .hint button::after { content: "Sair"; font-size: 14px; } }
  .actions { position: sticky; bottom: 0; background: var(--bg); padding: 6px 0 14px; }
  .body { padding-bottom: 0; }
  @media (max-height: 480px) { .help { display: none; } .body { gap: 11px; } }
  @keyframes sobe { from { transform: translateY(115%); } }
  @media (max-width: 720px) { .card { max-height: max(54%, 242px); animation: sobe .34s cubic-bezier(.2,.8,.2,1) .26s backwards; } .preview { padding-block: 7px; } }
  @media (max-width: 340px), (max-width: 520px) and (max-height: 334px) { .hint { top: 4px; bottom: auto; right: 50%; transform: translateX(50%); } }`;

function vigiarInterface() {
  const raiz = interfaceDaCaneta();
  if (!raiz || raiz.pronta) return;
  raiz.pronta = true;
  const estilo = quadro.contentDocument.createElement("style");
  estilo.textContent = AJUSTES;
  raiz.append(estilo);
  raiz.host.toggleAttribute("data-filme", estado.filme);
  new MutationObserver(() => {
    if (estado.ato === 1 && !fichaDaCaneta() && !estado.salvando && risco.existe) {
      risco.soltar();
      estado.alvo = null;
    }
    // "Maior" e "Menor", na ficha, trocam o trecho.
    const trecho = fichaDaCaneta() && risco.existe && trechoDaCaneta();
    if (trecho && trecho !== estado.alvo) {
      estado.alvo = trecho;
      circularTrecho();
    }
    botoes();
  }).observe(raiz.querySelector(".layer"), { childList: true, subtree: true, attributeFilter: ["disabled"] });
}

async function ligarPena() {
  await pegarCaneta();
  vigiarInterface();
  botoes();
}

/** Os mesmos eventos que o mouse ou o dedo geram na caneta. */
function riscarNa(canvas, tipo, p) {
  canvas.setPointerCapture = () => {}; // só aceita ponteiros de verdade
  canvas.dispatchEvent(new PointerEvent(tipo, { bubbles: true, composed: true, button: 0, buttons: 1, clientX: p.x, clientY: p.y }));
  delete canvas.setPointerCapture;
}

/** O círculo do exemplo, ponto a ponto. */
async function circularSozinho(s, ms = 1100) {
  const doc = quadro.contentDocument;
  const canvas = interfaceDaCaneta()?.querySelector("canvas");
  if (!canvas) return;
  const pts = circular(retanguloDo(doc.querySelector(SITES[estado.site].principal)));
  for (let i = 0; i < pts.length; i++) {
    if (s !== sessao || !canvas.isConnected) return;
    riscarNa(canvas, i ? "pointermove" : "pointerdown", pts[i]);
    if (!parado.matches) await dorme(ms / pts.length);
  }
  riscarNa(canvas, "pointerup", pts.at(-1));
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
      const pts = circular(retanguloDo(quadro.contentDocument.querySelector(SITES[estado.site].principal)), undefined, 60);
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
  return new Set([...(t >= MUDA_FORA && estado.fora ? [estado.fora] : []), ...(t >= MUDA_DENTRO ? estado.dentro : [])]);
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
  return { checagens, fim, aviso: checagens.find((c) => c.mudanca && c.hora >= MUDA_DENTRO) ?? null, primeiraDepois: (t) => checagens.find((c) => c.hora >= t) };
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
  let ms = 0, antes = performance.now();
  if (!parado.matches) {
    for (;;) {
      // Fora da tela, a noite espera.
      const agora = performance.now();
      if (visivel) ms += Math.min(agora - antes, 250) * velocidade;
      antes = agora;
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
  $("#arco .fora")?.toggleAttribute("hidden", !estado.fora || t < MUDA_FORA);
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
  if (estado.fora && t >= MUDA_FORA && t < fora) return "O site mudou fora do seu círculo. Sem aviso.";
  if (t >= fora && t < fora + 70 * MIN) return `Checagem das ${relogio(fora)}: seu trecho está igual. Pode dormir.`;
  return `${n} ${n === 1 ? "checagem" : "checagens"}. Tudo igual.`;
}

/** "R$" e o valor ficam na mesma linha. */
const juntarPreco = (texto) => texto?.replace(/R\$ /g, "R$\u00a0") ?? "";

async function acordar() {
  const { checagens, aviso } = estado.noite;
  const antes = $("#antes"), depois = $("#depois");
  const contagem = `${checagens.length} ${checagens.length === 1 ? "checagem" : "checagens"}`;
  antes.classList.remove("semrisco");
  if (aviso) {
    const { kind, beforeText, afterText, summary } = aviso.mudanca;
    antes.hidden = kind !== "changed";
    // Em um bloco grande, só o pedaço que mudou, como no aviso.
    const curto = beforeText.length > 24 || afterText.length > 26 ? summary.match(/^“(.+)” virou “(.+)”$/) : null;
    antes.textContent = juntarPreco(curto?.[1] ?? beforeText);
    depois.textContent = juntarPreco(curto?.[2] ?? (kind === "changed" ? afterText : summary));
    $("#resumo").textContent = `O site mudou às ${relogio(MUDA_DENTRO)}. Você soube ${demora(aviso.hora - MUDA_DENTRO)} depois, com ${contagem} e\u00a01\u00a0aviso.`;
  } else {
    antes.hidden = true;
    depois.textContent = "Nenhum aviso.";
    $("#resumo").textContent = `Foram ${contagem}. O site mudou, mas nada do jeito que você pediu para avisar.`;
  }
  $("#fala-3").classList.toggle("longo", antes.textContent.length > 24 || depois.textContent.length > 26);
  if (!$(`#ritmo input[value="${estado.watch.intervalMinutes}"]:checked`)) mostrarRitmos(estado.watch.intervalMinutes);
  irPara(3);
  ligarLua();
  await buscarAvisos();
  if (!estado.filme) dispatchEvent(new CustomEvent("trecho", { detail: { site: estado.site, seletor: estado.seletor, risco } }));
}

function avisar({ id, title, message, contextMessage }) {
  const caixa = $("#aviso");
  caixa.innerHTML = '<button><img src="painel/favicon.svg" alt="" /><strong></strong><span></span><small></small></button>';
  caixa.querySelector("strong").textContent = title;
  caixa.querySelector("span").textContent = juntarPreco(message);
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

/** As opções da cena, mais a que a pessoa tiver escolhido na ficha. */
function mostrarRitmos(escolhido) {
  const opcoes = INTERVALOS.some(([min]) => min === escolhido) ? INTERVALOS : [...INTERVALOS, [escolhido, `${escolhido} min`]].sort(([a], [b]) => a - b);
  $("#ritmo").querySelectorAll("label").forEach((l) => l.remove());
  for (const [min, nome] of opcoes) $("#ritmo").insertAdjacentHTML("beforeend", `<label><input type="radio" name="ritmo" value="${min}" ${min === escolhido ? "checked" : ""} /><span>${nome}</span></label>`);
}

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
  const deitado = DEITADO.matches;
  estado.arco = deitado ? { W, topo: 46, base: 58, margem: 34 } : celular ? { W, topo: 66, base: 88, margem: 34 } : { W, topo: 50, base: 116, margem: Math.max(68, W * 0.05) };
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
    html += `<text x="${x}" y="${y + (deitado ? 22 : 32)}">${new Date(t).getHours()}h</text>`;
  }
  if (estado.noite) {
    const f = noArco(MUDA_FORA);
    html += `<g class="fora" hidden><circle cx="${f.x}" cy="${f.y}" r="5" /></g>`;
    if (aviso) {
      const { x, y } = noArco(aviso.hora);
      html += `<g class="achou" hidden><circle cx="${x}" cy="${y}" r="9" /><text ${aviso.hora > fim - HORA ? `x="${x - 58}" y="${y - 24}"` : `x="${x}" y="${W < 1400 ? y - 18 : y + 32}"`}>${relogio(aviso.hora)}</text></g>`;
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
  realcar(fim ? 3 : 2);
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
  folha.hidden = !gesto && !estado.filme && (estado.ato !== 1 || penaLigada() || Boolean(fichaDaCaneta()));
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
  subirSite();
  const caixa = pintarRisco();
  const foco = caixa && { x: caixa.x + v.x - area.x - 14, y: caixa.y + v.y - area.y - 10, w: caixa.w + 28, h: caixa.h + 20 };
  desenho.desenhar({ hora, lua: olho, foco, clarao: estado.clarao, agora });
  cena.classList.toggle("claro", ceuClaro(hora));
  const sombra = $("#penumbra");
  sombra.style.opacity = estado.ato === 1 ? 0 : escuridao(hora) * (0.86 - estado.clarao * 0.1);
  if (foco) {
    const cx = foco.x + foco.w / 2 - (j.x - area.x), cy = foco.y + foco.h / 2 - (j.y - area.y);
    sombra.style.maskImage = `radial-gradient(${foco.w * (caixa.h > 150 ? 0.76 : 0.62)}px ${foco.h * (caixa.h > 150 ? 0.8 : 0.66)}px at ${cx}px ${cy}px, transparent 72%, #000 100%)`;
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
  quadro.contentDocument.documentElement.style.userSelect = "none";
  estado.sobe = 0;
  quadro.contentDocument.body.style.translate = "";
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
  estado.pronto = estado.abrindo = true;
  await reinstalar();
  await abrirSite(id);
  if (s !== sessao) return;
  await ligarPena();
  estado.abrindo = false;
  botoes();
  if (!filme) fantasma(s);
  return s;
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

for (const b of document.querySelectorAll(".abas button")) b.addEventListener("click", () => comecar(b.dataset.site));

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
    // Na madrugada, o dono troca um texto fora do círculo e depois o principal, ou os que estiverem dentro.
    const { fora, principal, textos } = SITES[estado.site];
    const dentro = textosDentro(doc, estado.site, watch);
    estado.dentro = dentro.includes(principal) || !dentro.length ? [principal] : dentro;
    estado.fora = [fora, ...Object.keys(textos)].find((sel) => !dentro.includes(sel) && !estado.dentro.includes(sel));
    await dorme(parado.matches ? 0 : 700);
    if (s !== sessao) return;
    fichaDaCaneta()?.querySelector(".btn.ghost")?.click();
    dormir(estado.filme ? 1.35 : 1);
  },
});
requestAnimationFrame(quadroAQuadro);
abertura();
