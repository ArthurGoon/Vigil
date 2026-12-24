// O risco da caneta depois de solto: guardado em relação ao trecho, para acompanhar o texto quando ele muda.

export const limites = (pts) => {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};

/** Pontos de um círculo à mão em volta de um retângulo, com a volta passando do começo. Em bloco de várias linhas ele fica mais quadrado, para não cortar os cantos. */
export function circular(r, papel = { topo: 0, w: Infinity, h: Infinity }, passos = 46) {
  const bloco = r.linhas > 1, inteiro = bloco && r.w > papel.w * 0.75;
  const canto = inteiro ? 0.12 : bloco ? 0.27 : 1, tremor = inteiro ? 0.16 : 1;
  const folga = bloco ? [16, 14] : [Math.min(26, 12 + r.w * 0.06), 9];
  // Um bloco do tamanho da página é contornado por dentro dela.
  const esquerda = Math.max(8, r.x - folga[0]), direita = Math.min(papel.w - 14, r.x + r.w + folga[0]);
  const topo = bloco ? Math.max(papel.topo + 9, r.y - folga[1]) : r.y - folga[1], base = Math.min(papel.h - 12, r.y + r.h + folga[1]);
  const cx = (esquerda + direita) / 2, cy = (topo + base) / 2;
  const rx = Math.min((direita - esquerda) / 2, (cx - 5) / (1 + 0.09 * tremor)), ry = (base - topo) / 2;
  const curva = (v) => Math.sign(v) * Math.abs(v) ** canto;
  return Array.from({ length: passos + 1 }, (_, i) => {
    const k = i / passos;
    const a = -2.2 + k * Math.PI * 2.12;
    const torto = 1 + tremor * (0.045 * Math.sin(a * 2 + 0.6) + 0.05 * k);
    return { x: cx + rx * torto * curva(Math.cos(a)), y: cy + ry * torto * curva(Math.sin(a)) + 3 * k };
  });
}

/** Um trecho reto demais entre dois pontos: a mão correu, ou o navegador deixou de avisar. */
export function temSalto(pts) {
  const { w, h } = limites(pts);
  const maior = Math.max(...pts.slice(1).map((p, i) => Math.hypot(p.x - pts[i].x, p.y - pts[i].y)));
  return maior > Math.max(36, (w + h) * 0.24);
}

/** O traço passa por dentro do retângulo? Olha também o caminho entre os pontos. */
export function cruza(pts, r) {
  return pts.some((p, i) => {
    const q = pts[Math.max(0, i - 1)], partes = Math.ceil(Math.hypot(p.x - q.x, p.y - q.y) / 4) || 1;
    return Array.from({ length: partes }, (_, k) => [q.x + ((p.x - q.x) * (k + 1)) / partes, q.y + ((p.y - q.y) * (k + 1)) / partes]).some(([x, y]) => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h);
  });
}

/** Contorno com espessura: a linha afina onde a mão correu. */
export function contorno(pts, base = 4.6) {
  if (pts.length < 2) return "";
  const p = pts.filter((q, i) => i === 0 || Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y) > 0.5);
  if (p.length < 2) return "";
  const passo = p.map((q, i) => (i ? Math.hypot(q.x - p[i - 1].x, q.y - p[i - 1].y) : 0));
  const medio = passo.reduce((a, b) => a + b, 0) / (p.length - 1);
  let grossura = base * 0.7;
  const A = [], B = [];
  p.forEach((q, i) => {
    const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)];
    const n = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const alvo = base * Math.min(1.25, Math.max(0.55, 1.35 - 0.42 * (passo[i] / medio)));
    grossura += (alvo - grossura) * 0.25;
    const ponta = Math.min(1, 0.35 + Math.min(i, p.length - 1 - i) / 5);
    const g = (grossura * ponta) / 2;
    A.push([q.x - ((b.y - a.y) / n) * g, q.y + ((b.x - a.x) / n) * g]);
    B.push([q.x + ((b.y - a.y) / n) * g, q.y - ((b.x - a.x) / n) * g]);
  });
  const todos = [...A, ...B.reverse()];
  const f = (v) => v.toFixed(1);
  let d = `M${f(todos[0][0])} ${f(todos[0][1])}`;
  for (let i = 1; i < todos.length; i++) {
    const [x, y] = todos[i], [u, v] = todos[(i + 1) % todos.length];
    d += `Q${f(x)} ${f(y)} ${f((x + u) / 2)} ${f((y + v) / 2)}`;
  }
  return `${d}Z`;
}

export class Risco {
  constructor(path) {
    this.path = path;
    this.partes = null;
  }

  get existe() {
    return Boolean(this.partes);
  }

  /** Prende o desenho ao retângulo do texto: folga fixa em volta, forma proporcional. */
  prender(pts, r) {
    const b = limites(pts);
    this.folga = { x: r.x - b.x, y: r.y - b.y, w: b.w - r.w, h: b.h - r.h };
    this.chave = null;
    this.partes = pts.map((p) => ({ x: (p.x - b.x) / (b.w || 1), y: (p.y - b.y) / (b.h || 1) }));
  }

  caixa(r) {
    const { x, y, w, h } = this.folga;
    return { x: r.x - x, y: r.y - y, w: Math.max(r.w + w, 12), h: Math.max(r.h + h, 8) };
  }

  desenhar(r) {
    const b = this.caixa(r);
    const chave = [b.x, b.y, b.w, b.h].map((v) => v.toFixed(1)).join();
    if (chave === this.chave) return b;
    this.chave = chave;
    this.path.setAttribute("d", contorno(this.partes.map((p) => ({ x: b.x + p.x * b.w, y: b.y + p.y * b.h }))));
    return b;
  }

  soltar() {
    this.partes = this.chave = null;
    this.path.setAttribute("d", "");
  }
}
