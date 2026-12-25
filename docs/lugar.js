// Girar o celular ou mudar o zoom muda a altura de tudo: guarda em que parte da página a pessoa está e volta para ela.
const main = document.querySelector("main"), raiz = document.documentElement;
const soltas = [...main.querySelectorAll("section")].filter((s) => !s.parentElement.closest("section") && !/absolute|fixed/.test(getComputedStyle(s).position));
const partes = soltas.length ? soltas : [main];
// innerWidth e innerHeight oscilam no celular enquanto o navegador ajusta o zoom; as medidas da raiz, não
let lugar = null, voltando = false, largura = raiz.clientWidth, altura = raiz.clientHeight;

// a barra do navegador e o teclado do celular mudam só a altura, e pouco ou com um campo em uso
const mudou = () => raiz.clientWidth !== largura || (Math.abs(raiz.clientHeight - altura) >= 120 && !document.activeElement?.matches("input, textarea, select"));

function guardar() {
  if (voltando || mudou()) return;
  if (scrollY <= 80) { lugar = null; return; }
  if (scrollY >= raiz.scrollHeight - raiz.clientHeight - 4) { lugar = { fim: true }; return; }
  // a parte que passa pelo meio da tela, ou a mais perto dele
  const meio = raiz.clientHeight / 2, longe = (r) => Math.max(r.top - meio, meio - r.bottom, 0);
  const [e, r] = partes.map((p) => [p, p.getBoundingClientRect()]).reduce((a, b) => (longe(b[1]) < longe(a[1]) ? b : a));
  lugar = { e, fracao: Math.max(0, Math.min(1, (meio - r.top) / r.height)) };
}

function voltar() {
  if (lugar.fim) return scrollTo({ top: raiz.scrollHeight, behavior: "instant" });
  const r = lugar.e.getBoundingClientRect();
  scrollTo({ top: scrollY + r.top + lugar.fracao * r.height - raiz.clientHeight / 2, behavior: "instant" });
}

addEventListener("scroll", guardar, { passive: true });
addEventListener("resize", () => {
  if (!mudou()) return;
  largura = raiz.clientWidth;
  altura = raiz.clientHeight;
  if (!lugar) return;
  voltando = true;
  // duas vezes: a segunda acerta o que a própria página redesenhou depois da primeira
  requestAnimationFrame(() => { voltar(); requestAnimationFrame(() => { voltar(); requestAnimationFrame(() => { voltando = false; guardar(); }); }); });
});
