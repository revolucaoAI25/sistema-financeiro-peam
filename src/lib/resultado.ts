import "server-only";
import { linhas } from "./dados";
import { centavos, somaMes } from "./formato";
import type { Area, Grupo } from "./rotulos";
import { banco } from "./supabase/servidor";

export type Mes = { mes: string; receita: number; areas: Partial<Record<Area, number>>; grupos: Partial<Record<Grupo, number>>; semComissao: number; despesas: number; parceiro: number };
/** Resultado mês a mês pela parte própria do escritório; repasses a terceiros ficam de fora. */
export async function resultados(de: string, ate: string): Promise<Mes[]> {
  const db = await banco();
  const [r, d] = await Promise.all([
    db.from("v_receita_mes").select("*").gte("competencia", de).lte("competencia", ate).then((x) => linhas<{ competencia: string; area: Area; valor: number }>(x)),
    db.from("v_despesa_mes").select("*").gte("competencia", de).lte("competencia", ate).then((x) => linhas<{ competencia: string; grupo: Grupo; valor: number; valor_parceiro: number }>(x)),
  ]);
  const saida: Mes[] = [];
  for (let m = de; m <= ate; m = somaMes(m, 1)) {
    const x: Mes = { mes: m, receita: 0, areas: {}, grupos: {}, semComissao: 0, despesas: 0, parceiro: 0 };
    r.filter((l) => l.competencia === m).forEach((l) => { x.areas[l.area] = l.valor; x.receita = centavos(x.receita + l.valor); });
    d.filter((l) => l.competencia === m && l.grupo !== "repasses").forEach((l) => {
      const v = centavos(l.valor - l.valor_parceiro);
      x.grupos[l.grupo] = v; x.despesas = centavos(x.despesas + v); x.parceiro = centavos(x.parceiro + l.valor_parceiro);
      if (l.grupo !== "distribuicao") x.semComissao = centavos(x.semComissao + v);
    });
    saida.push(x);
  }
  return saida;
}
