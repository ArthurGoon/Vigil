// Liga as peças reais do Vigil: a API com o agendador (vigil.js), a extensão (extensao.js),
// a caneta (caneta.js) e o painel (painel/). O que falta fora do Chrome, como avisos e abas,
// é substituído aqui pelo mínimo.
import { createDemo, setClock } from "./vigil.js";
import { SITES } from "./sites.js";

const originais = {};

export async function carregar(id) {
  originais[id] ??= await (await fetch(SITES[id].arquivo)).text();
}

/** O HTML que o Vigil lê: o arquivo do site com os textos que o dono já trocou. */
export function htmlDe(id, trocados) {
  const doc = new DOMParser().parseFromString(originais[id], "text/html");
  for (const sel of trocados) doc.querySelector(sel).textContent = SITES[id].textos[sel];
  return `<!doctype html>${doc.documentElement.outerHTML}`;
}

export function textoOriginal(id, sel) {
  return new DOMParser().parseFromString(originais[id], "text/html").querySelector(sel).textContent;
}

/** Leva o site que está na tela ao mesmo estado, animando só o que trocou. */
export function mostrar(doc, id, trocados, animar = true) {
  for (const [sel, novo] of Object.entries(SITES[id].textos)) {
    const el = doc.querySelector(sel);
    if (!el) continue;
    el.dataset.antes ??= el.textContent;
    const texto = trocados.has(sel) ? novo : el.dataset.antes;
    if (el.textContent === texto) continue;
    el.textContent = texto;
    if (animar) el.animate([{ opacity: 0, transform: "translateY(0.35em)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(.2,.8,.2,1)" });
  }
}

const dobra = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Quais textos do site estão dentro do que foi marcado. */
export function textosDentro(doc, id, watch) {
  const { textos, principal } = SITES[id];
  const alvo = watch.cssSelector && doc.querySelector(watch.cssSelector);
  const busca = dobra(watch.targetText ?? "");
  const dentro = Object.keys(textos).filter((sel) => {
    const el = doc.querySelector(sel);
    if (alvo) return el === alvo || alvo.contains(el) || el.contains(alvo);
    return dobra(textos[sel]).includes(busca) || dobra(el.dataset.antes ?? el.textContent).includes(busca);
  });
  if (dentro.includes(principal) || !dentro.length) return [principal];
  return dentro;
}

// O relógio é um só para a página inteira, então cada uso espera o anterior terminar.
let fila = Promise.resolve();
export function noHorario(hora, fn) {
  const vez = fila.then(async () => {
    setClock(hora);
    return fn();
  });
  fila = vez.catch(() => {});
  return vez;
}

/** Um Vigil inteiro, com banco em memória, acompanhando um dos sites. */
export class Vigil {
  constructor(id) {
    this.id = id;
    this.trocados = new Set();
    this.foraDoAr = false;
    this.demo = createDemo(async (url) => {
      if (url !== SITES[id].endereco) throw new Error("Nesta demonstração só existem os três sites de exemplo");
      if (this.foraDoAr) throw new Error("A página respondeu HTTP 503");
      return { html: htmlDe(id, this.trocados), httpStatus: 200, finalUrl: url };
    });
  }

  async api(caminho, method = "GET", body) {
    const res = await this.demo.request(`/api${caminho}`, { method, headers: { "content-type": "application/json" }, body: body && JSON.stringify(body) });
    return res.json();
  }

  proxima() {
    return this.demo.nextCheck();
  }

  /** O agendador trabalha no horário marcado. Devolve o que ficou gravado sobre o alerta. */
  async conferir(watchId, hora) {
    return noHorario(hora, async () => {
      const ultima = (await this.api("/changes?limit=1")).latestId;
      await this.demo.runDue();
      const { watch } = await this.api(`/watches/${watchId}`);
      const { changes } = await this.api(`/watches/${watchId}/changes`);
      return { hora, watch, mudanca: changes.find((c) => c.id > ultima) ?? null };
    });
  }
}

// O pedaço da API do Chrome que a extensão usa

const ouvintes = {};
const evento = (nome) => ({ addListener: (fn) => (ouvintes[nome] = fn), removeListener: () => {} });
let memoria = {};
let caneta = null;
let palco = null;

/** `palco`: { quadro, vigil(), hora(), aviso(dados), painel(hash), salvo(watch) } */
export async function ligarExtensao(novoPalco) {
  palco = novoPalco;
  window.demoChrome = {
    alarms: { create() {}, onAlarm: evento("alarme") },
    commands: { onCommand: evento("comando") },
    contextMenus: { removeAll: (fim) => fim(), create() {}, onClicked: evento("menu") },
    action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    runtime: { onInstalled: evento("instalada"), onStartup: evento("inicio"), onMessage: evento("mensagem") },
    storage: {
      local: {
        get: async (chave) => ({ [chave]: memoria[chave] }),
        set: async (valores) => void Object.assign(memoria, valores),
        remove: async (chave) => void delete memoria[chave],
      },
    },
    tabs: {
      get: async (id) => ({ id, url: SITES[palco.vigil().id].endereco }),
      create: async ({ url }) => palco.painel(new URL(url).hash),
      sendMessage: async (_id, mensagem) => caneta(mensagem, null, () => {}),
    },
    scripting: {
      executeScript: () =>
        new Promise((fim, erro) => {
          const doc = palco.quadro.contentDocument;
          const script = doc.createElement("script");
          script.src = new URL("caneta.js", location.href).href;
          script.onload = fim;
          script.onerror = erro;
          doc.head.append(script);
        }),
    },
    notifications: { create: (id, dados) => palco.aviso({ id, ...dados }), clear() {}, onClicked: evento("aviso") },
  };
  // A caneta, os avisos e o painel falam com a API na hora em que a cena está.
  const pedir = (caminho, init) => noHorario(palco.hora(), () => palco.vigil().demo.request(caminho, init));
  window.demoFetch = (url, init) => pedir(new URL(url).pathname + new URL(url).search, init);
  window.vigilDemo = { request: pedir, agora: () => palco.hora(), endereco: () => SITES[palco.vigil().id].endereco };
  await import("./extensao.js");
}

/** Extensão recém-instalada: esquece o que já avisou. */
export async function reinstalar() {
  memoria = {};
  ouvintes.instalada();
  await window.vigilPoll();
}

export const buscarAvisos = () => window.vigilPoll();
export const abrirAviso = (id) => ouvintes.aviso(id);

/** O que a caneta enxerga do Chrome. O endereço do arquivo vira o endereço fictício do site. */
export function conectarCaneta() {
  const trocarEndereco = (m) => {
    const url = SITES[palco.vigil().id].endereco;
    return { ...m, ...(m.url && { url }), ...(m.watch && { watch: { ...m.watch, url } }) };
  };
  palco.quadro.contentWindow.demoChrome = {
    runtime: {
      id: "demo",
      getURL: (caminho) => new URL(`painel/${caminho}`, location.href).href,
      sendMessage: (mensagem, responder) =>
        void ouvintes.mensagem(trocarEndereco(mensagem), null, (resposta) => {
          responder(resposta);
          if (mensagem.type === "vigil:save" && resposta.ok) palco.salvo(resposta.data.watch);
        }),
      onMessage: { addListener: (fn) => (caneta = fn), removeListener() {} },
    },
  };
}

export const pegarCaneta = () => window.vigilStartPen(1);
