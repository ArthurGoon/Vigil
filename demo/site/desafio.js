// O desafio: a pessoa é dona do site e o relógio corre. Cada checagem é do agendador do produto;
// as quatro salas do prédio mostram até onde ela foi e o que encontrou.
import { ceuClaro, ceuEmCss } from "./ceu.js";
import { Vigil, carregar, mostrar, noHorario, textosDentro } from "./produto.js";
import { SITES } from "./sites.js";
import { Risco, circular } from "./tinta.js";

const $ = (sel) => document.querySelector(sel);
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const parado = matchMedia("(prefers-reduced-motion: reduce)");

const MIN = 60_000;
const OITO = new Date().setHours(32, 0, 0, 0);
const VELOCIDADE = 12 * MIN; // doze minutos do site por segundo
const INTERVALOS = [[15, "15 min"], [30, "30 min"], [60, "1 hora"]];

const secao = $("#desafio");
const quadro = $("#dono");
const risco = new Risco($("#d-risco"));
const salas = Object.fromEntries([...document.querySelectorAll(".sala")].map((el) => [el.dataset.sala, el]));
const jogo = { site: "show", seletor: null, intervalo: 60, t: OITO, pronto: false, visivel: false, conferindo: false, tocou: false };
const placar = { avisos: 0, enganos: 0 };

const relogio = (t) => {
  const d = new Date(t);
  return `${d.getHours()}h${String(d.getMinutes()).padStart(2, "0")}`;
};
const contar = () => {
  for (const [nome, n] of Object.entries(placar)) $(`#d-${nome}`).textContent = n;
};
const dizer = (texto, vitoria = false) => {
  $("#d-fato").textContent = texto;
  $("#d-fato").classList.toggle("vitoria", vitoria);
};
/** O vigia sobe um andar por etapa e volta para a agenda. */
function vigiaEm(nome) {
  const sala = salas[nome];
  $("#vigia").style.transform = `translateY(${sala.offsetTop - salas.agenda.offsetTop}px)`;
  $("#vigia").classList.toggle("claro", sala.classList.contains("acesa") || sala.classList.contains("erro"));
}
function acender(nome, classe = "acesa") {
  salas[nome].classList.add(classe);
  vigiaEm(nome);
}
const naSala = (nome, texto) => (salas[nome].querySelector("p").textContent = texto);

// O site

const AJUSTES = `
  [data-testid] { cursor: pointer; border-radius: 3px; text-decoration: underline dotted; text-decoration-thickness: max(2px, .035em); text-underline-offset: .16em; }
  h1 [data-testid] { text-decoration: none; }
  [data-testid]:hover { background: color-mix(in srgb, currentColor 16%, transparent); }
  [data-testid]:focus-visible { outline: 3px solid currentColor; outline-offset: 2px; }`;

async function montar(vez = (jogo.vez = (jogo.vez ?? 0) + 1)) {
  jogo.pronto = false;
  const { site, seletor, intervalo } = jogo;
  await carregar(site);
  if (!quadro.src.endsWith(SITES[site].arquivo)) {
    await new Promise((fim) => {
      quadro.addEventListener("load", fim, { once: true });
      quadro.src = SITES[site].arquivo;
    });
    await quadro.contentDocument.fonts.ready;
    prepararSite();
  }
  if (vez !== jogo.vez) return;
  const doc = quadro.contentDocument;
  const cssSelector = seletor ?? SITES[site].principal;
  jogo.vigil?.demo.stop();
  const vigil = new Vigil(site);
  mostrar(doc, site, vigil.trocados, false);
  const { watch } = await noHorario(jogo.t, () => vigil.api("/watches", "POST", { url: SITES[site].endereco, cssSelector, targetText: doc.querySelector(cssSelector).textContent.trim(), intervalMinutes: intervalo }));
  if (vez !== jogo.vez) return;
  Object.assign(jogo, { vigil, watch, dentro: textosDentro(doc, site, watch), lido: "", diferenteDesde: null, tempoTrocado: 0, foraAgora: false });
  jogo.alvo = doc.querySelector(cssSelector);
  if (!jogo.traco) risco.prender(circular(retangulo()), retangulo());
  for (const el of doc.querySelectorAll("[data-testid]")) el.setAttribute("aria-pressed", "false");
  $("#d-queda").setAttribute("aria-pressed", "false");
  apagar();
  naSala("agenda", `Próxima às ${relogio(vigil.proxima())}`);
  naSala("leitura", "Pronta");
  naSala("comparacao", "Guarda a última leitura");
  naSala("aviso", "Silêncio");
  jogo.texto = trechoAgora();
  folhas(jogo.texto, jogo.texto);
  jogo.pronto = true;
}

function prepararSite() {
  const doc = quadro.contentDocument;
  const estilo = doc.createElement("style");
  estilo.textContent = AJUSTES;
  doc.head.append(estilo);
  for (const sel of Object.keys(SITES[jogo.site].textos)) {
    const el = doc.querySelector(sel);
    el.tabIndex = 0;
    el.setAttribute("role", "button");
    const trocar = () => {
      jogo.tocou = true;
      trocarTexto(sel);
    };
    el.addEventListener("click", trocar);
    el.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      trocar();
    });
  }
}

function retangulo() {
  const faixa = jogo.alvo.ownerDocument.createRange();
  faixa.selectNodeContents(jogo.alvo);
  const r = faixa.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
}

const trechoAgora = () => jogo.alvo.textContent.replace(/\s+/g, " ").trim();
const dentroAgora = () => jogo.dentro.filter((sel) => jogo.vigil.trocados.has(sel)).join();

function trocarTexto(sel) {
  if (!jogo.pronto) return;
  const { trocados } = jogo.vigil;
  if (!trocados.delete(sel)) trocados.add(sel);
  mostrar(quadro.contentDocument, jogo.site, trocados, !parado.matches);
  quadro.contentDocument.querySelector(sel).setAttribute("aria-pressed", String(trocados.has(sel)));
  if (!jogo.dentro.includes(sel)) {
    jogo.foraAgora = true;
    dizer("Trocou fora do círculo. Espere a próxima checagem.");
  } else if (dentroAgora() !== jogo.lido) {
    jogo.diferenteDesde ??= jogo.t;
    dizer("Trocou! Toque de novo e desfaça antes da checagem.");
  } else {
    jogo.tempoTrocado += jogo.t - (jogo.diferenteDesde ?? jogo.t);
    jogo.diferenteDesde = null;
    dizer("Desfez a tempo. Será que ele viu?");
  }
}

// A checagem, sala por sala

const apagar = () => Object.values(salas).forEach((s) => s.classList.remove("acesa", "erro"));
function folhas(antes, agora) {
  const [a, b] = salas.comparacao.querySelectorAll("span");
  a.textContent = antes;
  b.textContent = agora;
  salas.comparacao.querySelector("b").classList.toggle("difere", antes !== agora);
}

async function conferir(hora) {
  jogo.conferindo = true;
  const { vigil, watch, vez } = jogo;
  const antes = jogo.texto;
  const { mudanca, watch: depois } = await vigil.conferir(watch.id, hora);
  if (vez !== jogo.vez) return void (jogo.conferindo = false);
  const caiu = depois.lastStatus === "error";
  const enganou = !caiu && !mudanca && jogo.tempoTrocado > 0;
  const passo = parado.matches ? 0 : Math.min(230, (jogo.intervalo * MIN * 1000) / VELOCIDADE / 7);
  const agora = trechoAgora();
  const fora = jogo.foraAgora;
  const minutos = Math.max(1, Math.round(jogo.tempoTrocado / MIN));
  if (!caiu) Object.assign(jogo, { lido: dentroAgora(), texto: agora, diferenteDesde: null, tempoTrocado: 0, foraAgora: false });

  apagar();
  $(".jogo .visor").classList.remove("confere");
  void $(".jogo .visor").offsetWidth;
  $(".jogo .visor").classList.add("confere");
  acender("agenda");
  naSala("agenda", `${relogio(hora)}: hora de conferir`);
  await dorme(passo);
  acender("leitura", caiu ? "erro" : "acesa");
  const proxima = relogio(Date.parse(depois.nextCheckAt));
  if (caiu) {
    naSala("leitura", `${depois.lastError}. Nova tentativa às ${proxima}`);
    dizer("O site caiu. Erro não é mudança: ele tenta de novo e não acorda ninguém.");
  } else {
    naSala("leitura", "Leu a página inteira");
    await dorme(passo);
    acender("comparacao");
    folhas(antes, agora);
    naSala("comparacao", mudanca ? "Diferente da última leitura" : "Igual à última leitura");
    if (mudanca) {
      await dorme(passo);
      acender("aviso");
      naSala("aviso", mudanca.summary);
      placar.avisos++;
      dizer(`Pego às ${relogio(hora)}: ponto do vigia. Agora ele guarda “${agora.length > 34 ? `${agora.slice(0, 32).trim()}…` : agora}”.`);
    } else {
      naSala("aviso", "Silêncio");
      if (enganou) {
        placar.enganos++;
        dizer(`Ponto seu: trocado por ${minutos} ${minutos === 1 ? "minuto" : "minutos"} e ele não viu. ${jogo.intervalo > 15 ? "Consegue com checagem a cada 15 min?" : "É o limite de quem confere de tempos em tempos."}`, true);
      } else if (fora) dizer("O trecho não mudou. O vigia nem se mexe.");
      else if (jogo.tocou) dizer("Tudo igual. Ninguém é acordado.");
    }
    contar();
  }
  $(".jogo").classList.toggle("jogou", jogo.tocou);
  await dorme(parado.matches ? 0 : passo * 2.6);
  if (vez === jogo.vez) {
    for (const [nome, sala] of Object.entries(salas)) if (nome !== "aviso" || !mudanca) sala.classList.remove("acesa", "erro");
    naSala("agenda", `Próxima às ${proxima}`);
    salas.leitura.classList.toggle("erro", caiu);
    vigiaEm("agenda");
  }
  jogo.conferindo = false;
}

/** Um recado por vez, preso ao círculo, até o primeiro ponto da pessoa. */
function recado(caixa) {
  const falta = jogo.vigil.proxima() - jogo.t;
  const trocado = jogo.diferenteDesde !== null;
  $("#d-pressa").classList.toggle("pressa", trocado && falta < jogo.intervalo * MIN * 0.3);
  const texto = placar.enganos || jogo.tempoTrocado ? "" : trocado ? `Desfaça antes das ${relogio(jogo.vigil.proxima())}` : placar.avisos ? "Toque e desfaça a tempo" : "Toque para trocar";
  const b = $("#d-bilhete");
  if (b.textContent !== texto) b.textContent = texto;
  b.hidden = !texto;
  if (!texto) return;
  const W = quadro.clientWidth, H = quadro.clientHeight, w = b.offsetWidth, h = b.offsetHeight;
  const cabe = caixa.x + caixa.w + 14 + w < W;
  const x = cabe ? caixa.x + caixa.w + 12 : Math.max(8, caixa.x + 6);
  const y = cabe ? caixa.y + (caixa.h - h) / 2 : caixa.y + caixa.h + h - 5 < H ? Math.min(caixa.y + caixa.h + 6, H - h - 4) : caixa.y - h - 6;
  b.style.transform = `translate(${x}px, ${y}px)`;
}

// O relógio

let ultimo = 0;
function correr(agora) {
  requestAnimationFrame(correr);
  const passou = Math.min(agora - ultimo, 100);
  ultimo = agora;
  if (!jogo.pronto) return;
  recado(risco.desenhar(retangulo()));
  if (!jogo.visivel) return;
  if (!jogo.pausado) {
    const proxima = jogo.vigil.proxima();
    jogo.t = Math.min(jogo.t + (passou / 1000) * VELOCIDADE, proxima);
    if (jogo.t >= proxima && !jogo.conferindo) conferir(proxima);
  }
  const falta = Math.max(0, jogo.vigil.proxima() - jogo.t);
  $("#d-hora").textContent = relogio(jogo.t);
  $("#d-falta").textContent = jogo.pausado ? "Relógio parado" : `Próxima em ${Math.ceil(falta / MIN)} min`;
  $("#d-barra").style.transform = `scaleX(${Math.min(1, falta / (jogo.intervalo * MIN))})`;
  const d = new Date(jogo.t);
  const hora = d.getHours() + d.getMinutes() / 60;
  if (hora !== jogo.ceu) {
    jogo.ceu = hora;
    secao.style.background = ceuEmCss(hora);
    secao.classList.toggle("claro", ceuClaro(hora));
  }
  $("#ponteiro-m").setAttribute("transform", `rotate(${d.getMinutes() * 6} 131 30)`);
  $("#ponteiro-h").setAttribute("transform", `rotate(${(d.getHours() % 12) * 30 + d.getMinutes() / 2} 131 30)`);
}

for (const [min, nome] of INTERVALOS) $("#d-ritmo").insertAdjacentHTML("beforeend", `<label><input type="radio" name="d-ritmo" value="${min}" ${min === 60 ? "checked" : ""} /><span>${nome}</span></label>`);
$("#d-ritmo").addEventListener("change", (e) => {
  jogo.intervalo = Number(e.target.value);
  montar();
  dizer(`Agora ele confere a cada ${INTERVALOS.find(([m]) => m === jogo.intervalo)[1]}.`);
});
$("#d-queda").addEventListener("click", (e) => {
  if (!jogo.pronto) return;
  jogo.tocou = true;
  jogo.vigil.foraDoAr = !jogo.vigil.foraDoAr;
  e.currentTarget.setAttribute("aria-pressed", String(jogo.vigil.foraDoAr));
  dizer(jogo.vigil.foraDoAr ? "O site saiu do ar. Espere a próxima checagem." : "O site voltou.");
});
$("#d-pausa").addEventListener("click", (e) => {
  jogo.pausado = !jogo.pausado;
  e.currentTarget.setAttribute("aria-pressed", String(jogo.pausado));
});

/** O trecho que a pessoa circulou na cena de cima vem junto, com o risco dela, e começa outra partida. */
function trazerTrecho({ detail }) {
  Object.assign(placar, { avisos: 0, enganos: 0 });
  Object.assign(jogo, { tocou: false, t: OITO });
  contar();
  $(".jogo").classList.remove("jogou");
  dizer("Um segundo aqui vale 12 minutos no site.");
  jogo.site = detail.site;
  jogo.seletor = detail.seletor;
  jogo.traco = detail.risco.partes;
  Object.assign(risco, { partes: detail.risco.partes, folga: detail.risco.folga, chave: null });
  montar();
}
// Com o jogo na tela, a partida em curso não muda de site.
addEventListener("trecho", (e) => jogo.visivel || trazerTrecho(e));

// Prepara o jogo um pouco antes de ele aparecer e só corre o relógio com ele na tela.
new IntersectionObserver(([e]) => void (e.isIntersecting && !jogo.vez && montar()), { rootMargin: "500px" }).observe($(".jogo"));
new IntersectionObserver(
  ([e]) => void (jogo.visivel = e.isIntersecting),
  { threshold: 0.35 }
).observe($(".jogo"));
contar();
secao.style.background = ceuEmCss(8);
secao.classList.add("claro");
requestAnimationFrame(correr);
