import { centavos, semAcento } from "./formato";

export type LinhaBanco = { id: string; data: string; valor: number; historico: string };
export type Lancamento = { id: string; data: string; valor: number; favorecido: string | null; descricao: string };
export type Sugestao = { movimentos: string[]; confianca: "certa" | "provavel" };

const dias = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;
const palavras = (t: string) => new Set(semAcento(t).split(/[^a-z0-9]+/).filter((p) => p.length > 3));
export function parecidos(a: string, b: string) {
  const pa = palavras(a);
  return [...palavras(b)].filter((p) => pa.has(p)).length;
}

/**
 * Casa cada linha do banco com o que foi lançado.
 * "certa" só quando o valor é igual, a data é próxima e não há outro candidato possível;
 * o resto vira sugestão para uma pessoa confirmar. Um lançamento nunca é usado duas vezes.
 */
export function sugerir(linhas: LinhaBanco[], lancamentos: Lancamento[], janela = 4): Map<string, Sugestao> {
  const usados = new Set<string>();
  const saida = new Map<string, Sugestao>();
  const candidatos = (l: LinhaBanco) => lancamentos.filter((m) => !usados.has(m.id) && m.valor === l.valor && dias(m.data, l.data) <= janela);
  const concorrentes = (m: Lancamento) => linhas.filter((l) => !saida.has(l.id) && l.valor === m.valor && dias(m.data, l.data) <= janela);

  const ordenadas = [...linhas].sort((a, b) => a.data.localeCompare(b.data));
  for (const l of ordenadas) {
    const c = candidatos(l);
    if (c.length === 1 && concorrentes(c[0]).length === 1) {
      saida.set(l.id, { movimentos: [c[0].id], confianca: "certa" });
      usados.add(c[0].id);
    }
  }
  for (const l of ordenadas) {
    if (saida.has(l.id)) continue;
    const nota = (m: Lancamento) => parecidos(l.historico, `${m.favorecido ?? ""} ${m.descricao}`) * 10 - dias(m.data, l.data);
    const melhor = candidatos(l).sort((a, b) => nota(b) - nota(a))[0];
    if (melhor) {
      saida.set(l.id, { movimentos: [melhor.id], confianca: "provavel" });
      usados.add(melhor.id);
    }
  }
  // Um Pix só para salário + comissão da mesma pessoa: soma os lançamentos do mesmo favorecido.
  for (const l of ordenadas) {
    if (saida.has(l.id)) continue;
    const grupos = new Map<string, Lancamento[]>();
    for (const m of lancamentos) {
      if (usados.has(m.id) || !m.favorecido || dias(m.data, l.data) > janela || Math.sign(m.valor) !== Math.sign(l.valor)) continue;
      grupos.set(m.favorecido, [...(grupos.get(m.favorecido) ?? []), m]);
    }
    const g = [...grupos.values()].find((ms) => ms.length > 1 && centavos(ms.reduce((t, m) => t + m.valor, 0)) === l.valor);
    if (g) {
      saida.set(l.id, { movimentos: g.map((m) => m.id), confianca: "provavel" });
      g.forEach((m) => usados.add(m.id));
    }
  }
  return saida;
}
