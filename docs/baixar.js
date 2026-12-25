/** Baixa um arquivo da página. Rede ruim perde conexão no meio, então tenta até três vezes antes de desistir. */
export async function baixar(caminho, como = "json") {
  for (let vez = 1; ; vez++) {
    try {
      const r = await fetch(caminho);
      if (!r.ok) throw new Error(`${caminho}: ${r.status}`);
      return await r[como]();
    } catch (erro) {
      if (vez === 3) throw erro;
      await new Promise((pronto) => setTimeout(pronto, vez * 500));
    }
  }
}
