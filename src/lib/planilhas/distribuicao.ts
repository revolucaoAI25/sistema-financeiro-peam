/** Lê a distribuição como ela é escrita na planilha de receita: "AM 30% - RE 5% - CXP 15%". */
export type FatiaTexto = { sigla: string; percentual: number };

const APELIDOS: Record<string, string> = { ANDR: "AND", CXE: "CXP" };

export function lerDistribuicao(textos: string[], area: string): { fatias: FatiaTexto[]; sobra: string[] } {
  const fatias: FatiaTexto[] = [];
  const sobra: string[] = [];
  for (const texto of textos) {
    const resto = texto.replace(/\(.*?\)/g, (t) => (sobra.push(t), " ")).replace(/\b([A-Za-z]{2,5})\s*-?\s*(\d+(?:[.,]\d+)?)\s*%?(?=\s*(?:-|$|\s[A-Za-z]))/g, (_, s: string, n: string) => {
      let sigla = s.toUpperCase();
      // No eleitoral a caixinha já foi escrita como "CX"; é o mesmo pote do público.
      if (sigla === "CX" && (area === "eleitoral" || area === "publico")) sigla = "CXP";
      sigla = APELIDOS[sigla] ?? sigla;
      const percentual = Math.round(Number(n.replace(",", ".")) * 100) / 1e4;
      const igual = fatias.find((f) => f.sigla === sigla);
      if (igual) igual.percentual += percentual;
      else fatias.push({ sigla, percentual });
      return " ";
    });
    const limpo = resto.replace(/[\s-]+/g, " ").trim();
    if (limpo) sobra.push(limpo);
  }
  return { fatias, sobra };
}
