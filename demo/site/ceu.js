// A cena desenhada: céu, sol, estrelas, cidade e o facho da lua.
// Tudo é função da hora, então arrastar a lua para trás refaz a mesma noite.

const CEU = [
  // hora, alto, meio, horizonte
  [0, "#15100e", "#211714", "#35211b"],
  [4.4, "#17110f", "#271a16", "#40261d"],
  [5.4, "#3a2320", "#74402f", "#c9714a"],
  [6.2, "#b26a4e", "#e39a6d", "#ffc98f"],
  [7, "#f3a978", "#fac699", "#ffe2b8"],
  [9, "#f7c79c", "#fbdab6", "#ffeccf"],
  [15.5, "#f4bd8c", "#f9d2a8", "#ffe4bd"],
  [17, "#8f4a34", "#d27648", "#ffb06a"],
  [18, "#2f1b18", "#7c3524", "#f08a4b"],
  [19, "#201513", "#52271e", "#c25a34"],
  [20.5, "#181210", "#2c1b17", "#5f3224"],
  [24, "#15100e", "#211714", "#35211b"],
];
const CIDADE = [
  // hora, camada longe, meio, perto
  [0, "#2a1c18", "#221713", "#1c1310"],
  [5, "#33211c", "#271a16", "#1c1310"],
  [6.5, "#b0694c", "#6d3d2e", "#1c1310"],
  [9, "#d79a72", "#8f573f", "#1c1310"],
  [16, "#c98558", "#824c36", "#1c1310"],
  [18, "#6b2f22", "#43211a", "#1c1310"],
  [19.5, "#38211b", "#291915", "#1c1310"],
  [24, "#2a1c18", "#221713", "#1c1310"],
];

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const css = (c, alpha = 1) => `rgb(${c.map(Math.round).join(" ")} / ${alpha})`;
const limita = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const suave = (a, b, v) => {
  const k = limita((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};

function naHora(tabela, hora) {
  const h = ((hora % 24) + 24) % 24;
  let i = 0;
  while (tabela[i + 1][0] < h) i++;
  const [a, b] = [tabela[i], tabela[i + 1]];
  const k = (h - a[0]) / (b[0] - a[0]);
  return a.slice(1).map((cor, n) => mix(rgb(cor), rgb(b[n + 1]), k));
}

const luz = (c) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/** O texto da cena troca de claro para escuro quando o céu clareia. */
export const ceuClaro = (hora) => luz(mix(...naHora(CEU, hora).slice(0, 2), 0.6)) > 0.2;

/** O mesmo céu em CSS, para o desafio. */
export function ceuEmCss(hora) {
  const [alto, meio, horizonte] = naHora(CEU, hora);
  return `linear-gradient(${css(alto)}, ${css(meio)} 55%, ${css(horizonte)})`;
}

/** 0 de dia, 1 no meio da noite. */
export function escuridao(hora) {
  const h = ((hora % 24) + 24) % 24;
  return h > 12 ? suave(18.2, 20.5, h) : 1 - suave(5, 6.5, h);
}

function sorteio(semente) {
  let s = semente;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** Uma fileira de prédios com janelas. Cada janela tem hora de apagar e de acender. */
function fileira(W, base, { min, max, largura, semente, passo, rua }) {
  const r = sorteio(semente);
  const predios = [];
  for (let x = -20; x < W + 20; ) {
    const w = largura * (0.6 + r() * 0.9);
    const h = min + (max - min) * r();
    const predio = { x, y: base - h, w: w + 1, h, topo: Math.floor(r() * 5), janelas: [] };
    const colunas = Math.max(2, Math.floor((w - 10) / passo));
    const folga = (w - colunas * passo) / 2 + passo * 0.26;
    for (let l = 0; l < Math.floor((h - 8) / (passo * 1.35)); l++) {
      for (let c = 0; c < colunas; c++) {
        if (r() < 0.36 || base - h + 10 + l * passo * 1.35 > base - rua - 4) continue;
        predio.janelas.push({
          x: x + folga + c * passo,
          y: base - h + 10 + l * passo * 1.35,
          apaga: r() < 0.035 ? 40 : 20 + r() ** 0.8 * 6.2,
          acende: 29 + r() * 2.2,
          tom: r(),
        });
      }
    }
    predios.push(predio);
    x += w + (r() < 0.2 ? 6 + r() * 16 : 0);
  }
  return { predios, lado: passo * 0.46 };
}

function silhueta(c, p) {
  c.fillRect(p.x, p.y, p.w, p.h);
  const m = p.x + p.w / 2;
  if (p.topo === 0) {
    c.fillRect(m - 9, p.y - 13, 18, 10);
    c.fillRect(m - 7, p.y - 4, 2, 5);
    c.fillRect(m + 5, p.y - 4, 2, 5);
  } else if (p.topo === 1) {
    c.fillRect(m + p.w * 0.2, p.y - 24, 1.6, 24);
    c.fillRect(m + p.w * 0.2 - 5, p.y - 19, 11, 1.4);
    c.fillRect(m + p.w * 0.2 - 3.5, p.y - 14, 8, 1.4);
  } else if (p.topo === 2) {
    c.beginPath();
    c.moveTo(p.x, p.y + 0.5);
    c.lineTo(m, p.y - 11);
    c.lineTo(p.x + p.w, p.y + 0.5);
    c.fill();
  } else if (p.topo === 3) c.fillRect(p.x + 5, p.y - 6, p.w * 0.42, 7);
}

export class Cena {
  constructor(fundo, frente) {
    this.fundo = fundo.getContext("2d");
    this.frente = frente.getContext("2d");
  }

  medir(W, H, chao, painel) {
    Object.assign(this, { W, H, chao, painel });
    for (const c of [this.fundo, this.frente]) {
      const dpr = Math.min(devicePixelRatio || 1, 1.5);
      c.canvas.width = W * dpr;
      c.canvas.height = H * dpr;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const celular = (this.celular = W <= 860);
    const rua = (this.rua = celular ? 70 : 44); // faixa lisa na base, onde fica a nota
    const alto = H - chao, alt = chao - rua;
    this.longe = fileira(W, H, { min: rua + alt * 0.62, max: rua + alt * 1.02, largura: celular ? 34 : 58, semente: 11, passo: celular ? 8 : 10, rua });
    this.meio = fileira(W, H, { min: rua + alt * 0.3, max: rua + alt * 0.72, largura: celular ? 46 : 82, semente: 29, passo: celular ? 9 : 12, rua });
    this.perto = fileira(W, H, { min: rua, max: rua + alt * 0.3, largura: celular ? 70 : 128, semente: 5, passo: celular ? 11 : 15, rua });
    const r = sorteio(3);
    this.estrelas = Array.from({ length: celular ? 60 : 170 }, () => ({ x: r() * W, y: r() * alto * 0.9, s: 0.5 + r() * 1.1, f: r() * 6 }));
  }

  /** `foco`: o trecho circulado, na cena. `clarao`: 0 a 1, a checagem acontecendo. */
  desenhar({ hora, lua, foco = null, clarao = 0, agora = 0 }) {
    const noite = escuridao(hora);
    // O céu e a cidade mudam devagar: um quadro sim, outro não. A lua e o facho, sempre.
    this.par = !this.par;
    if (this.par || !this.desenhado) this.paisagem(hora, noite, agora);
    this.desenhado = true;
    this.facho(foco, lua, noite, clarao);
  }

  paisagem(hora, noite, agora) {
    const { fundo: c, W, H } = this;
    const [alto, meio, horizonte] = naHora(CEU, hora);
    const g = c.createLinearGradient(0, 0, 0, H - this.chao * 0.3);
    g.addColorStop(0, css(alto));
    g.addColorStop(this.celular ? 0.8 : 0.62, css(meio));
    g.addColorStop(1, css(horizonte));
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);

    this.sol(c, hora, horizonte);
    if (noite > 0.05) {
      for (const e of this.estrelas) {
        c.fillStyle = `rgb(255 232 205 / ${noite * (0.35 + 0.25 * Math.sin(agora / 900 + e.f))})`;
        c.fillRect(e.x, e.y, e.s, e.s);
      }
    }

    const cores = naHora(CIDADE, hora);
    this.camada(c, this.longe, cores[0], hora, 0.7);
    this.camada(c, this.meio, cores[1], hora, 0.9);
    if (!this.celular) this.postes(c);
    this.camada(c, this.perto, cores[2], hora, 1);
    c.fillStyle = css(cores[2]);
    c.fillRect(0, H - this.rua, W, this.rua);
  }

  sol(c, hora, cor) {
    const h = ((hora % 24) + 24) % 24;
    const poente = h > 12;
    const altura = poente ? (18.9 - h) / 1.6 : (h - 5.7) / 1.9;
    if (altura < -0.4 || altura > 4) return;
    const x = poente ? this.W * 0.3 : this.W * 0.955;
    const y = this.H - this.chao * (0.34 + altura * 0.8);
    const raio = this.celular ? 34 : 62;
    const brilho = c.createRadialGradient(x, y, raio * 0.6, x, y, raio * 6);
    brilho.addColorStop(0, css(mix(cor, [255, 236, 200], 0.4), 0.75));
    brilho.addColorStop(1, css(cor, 0));
    c.fillStyle = brilho;
    c.fillRect(x - raio * 6, y - raio * 6, raio * 12, raio * 12);
    c.fillStyle = poente ? "#ffc27d" : "#fff6e0";
    c.beginPath();
    c.arc(x, y, raio, 0, 7);
    c.fill();
  }

  camada(c, { predios, lado }, cor, hora, forca) {
    c.fillStyle = css(cor);
    for (const p of predios) silhueta(c, p);
    const h = hora < 12 ? hora + 24 : hora;
    const dia = h > 31.2 && h < 41 ? 1 : 0;
    // Mesma cor, um preenchimento só: são centenas de janelas por quadro.
    const lotes = new Map();
    for (const p of predios) {
      for (const j of p.janelas) {
        const acesa = dia ? 0 : h < 29 ? suave(16.8 + j.tom * 1.6, 17 + j.tom * 1.8, h) * (1 - suave(j.apaga, j.apaga + 0.08, h)) : suave(j.acende, j.acende + 0.08, h) * (1 - suave(30.4, 31.2, h));
        if (acesa < 0.05) continue;
        const branca = j.tom > 0.75;
        const alfa = Math.round(acesa * forca * (branca ? 0.95 : 0.55 + j.tom * 0.4) * 8) / 8;
        const cor = `rgb(${branca ? "255 214 150" : "255 172 92"} / ${alfa})`;
        if (!lotes.has(cor)) lotes.set(cor, new Path2D());
        lotes.get(cor).rect(j.x, j.y, lado, lado * 1.3);
      }
    }
    for (const [cor, janelas] of lotes) {
      c.fillStyle = cor;
      c.fill(janelas);
    }
  }

  /** O site fica em um painel de telhado: dois postes e uma treliça até os prédios. */
  postes(c) {
    const { x, w, b } = this.painel;
    c.strokeStyle = "#1c1310";
    c.lineWidth = 7;
    c.beginPath();
    for (const k of [0.16, 0.84]) {
      c.moveTo(x + w * k, b - 4);
      c.lineTo(x + w * k, this.H);
    }
    c.stroke();
    c.lineWidth = 3;
    c.beginPath();
    for (const [k, d] of [[0.16, 1], [0.84, -1]]) {
      c.moveTo(x + w * k, b);
      c.lineTo(x + w * k + 62 * d, this.H);
      c.moveTo(x + w * k + 62 * d, b);
      c.lineTo(x + w * k, this.H);
    }
    c.stroke();
  }

  /** Do olho até as bordas do círculo, como a luz de um farol. */
  facho(foco, lua, noite, clarao) {
    const c = this.frente;
    c.clearRect(0, 0, this.W, this.H);
    // Só limpar não basta: sem nada novo pintado, o Chrome pode manter o último facho na tela.
    c.canvas.style.visibility = noite < 0.02 ? "hidden" : "";
    if (noite < 0.02) return;
    const raio = 190 + clarao * 90;
    const halo = c.createRadialGradient(lua.x, lua.y, 10, lua.x, lua.y, raio);
    halo.addColorStop(0, `rgb(255 226 190 / ${noite * (0.2 + clarao * 0.25)})`);
    halo.addColorStop(1, "rgb(255 226 190 / 0)");
    c.fillStyle = halo;
    c.fillRect(lua.x - raio, lua.y - raio, raio * 2, raio * 2);
    if (!foco) return;
    const cx = foco.x + foco.w / 2, cy = foco.y + foco.h / 2;
    // As retas que saem da lua e tangenciam a elipse iluminada: com ela virando um círculo, é um arco cosseno.
    const { x: px0, w: pw } = this.painel;
    const a = Math.min(foco.w * 0.54, cx - px0, px0 + pw - cx), b = foco.h * 0.56;
    const px = (lua.x - cx) / a, py = (lua.y - cy) / b;
    const meio = Math.atan2(py, px), abre = Math.acos(Math.min(1, 1 / Math.hypot(px, py)));
    const toca = (k) => [cx + a * Math.cos(meio + k * abre), cy + b * Math.sin(meio + k * abre)];
    const longe = Math.hypot(cx - lua.x, cy - lua.y);
    const nx = -(cy - lua.y) / longe, ny = (cx - lua.x) / longe;
    const pontas = [toca(1), toca(-1)].sort((p, q) => q[0] * nx + q[1] * ny - p[0] * nx - p[1] * ny);
    // A luz se dissolve antes da primeira ponta, para o cone não terminar em corte.
    const fim = Math.min(...pontas.map(([x, y]) => ((x - lua.x) * (cx - lua.x) + (y - lua.y) * (cy - lua.y)) / longe));
    const g = c.createLinearGradient(lua.x, lua.y, lua.x + ((cx - lua.x) / longe) * fim, lua.y + ((cy - lua.y) / longe) * fim);
    const f = noite * (0.2 + clarao * 0.5);
    g.addColorStop(0, `rgb(255 232 200 / ${f})`);
    g.addColorStop(0.72, `rgb(255 232 200 / ${f * 0.5})`);
    g.addColorStop(1, "rgb(255 232 200 / 0)");
    c.fillStyle = g;
    c.save();
    // O trecho iluminado fica limpo, e nada passa da borda de baixo do painel.
    const fora = new Path2D();
    fora.rect(0, 0, this.W, this.painel.b);
    fora.ellipse(cx, cy, a, b, 0, 0, Math.PI * 2);
    c.clip(fora, "evenodd");
    c.beginPath();
    c.moveTo(lua.x + nx * 7, lua.y + ny * 7);
    for (const [x, y] of pontas) c.lineTo(x, y);
    c.lineTo(lua.x - nx * 7, lua.y - ny * 7);
    c.fill();
    c.restore();
  }
}
