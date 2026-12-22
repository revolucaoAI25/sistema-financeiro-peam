import "server-only";
import { cache } from "react";
import { banco } from "./supabase/servidor";
import { calcularComissoes, calcularFator, type Ajuste, type Parametros } from "./calculo";
import { centavos, fimDoMes, soma } from "./formato";
import type { Caixinha, Categoria, Configuracao, Conta, Cota, Despesa, Movimento, Profissional, Recebimento } from "./tipos";

type Resposta = { data: unknown; error: { message: string } | null };
/** Falha alto: uma consulta com erro nunca pode parecer "nenhum lançamento". */
export function linhas<T>(r: Resposta): T[] {
  if (r.error) throw new Error(`Consulta falhou: ${r.error.message}`);
  return (r.data ?? []) as T[];
}
export function uma<T>(r: Resposta): T | null {
  if (r.error) throw new Error(`Consulta falhou: ${r.error.message}`);
  return (r.data ?? null) as T | null;
}
/** A API devolve no máximo 1.000 linhas por vez; aqui buscamos todas. A consulta precisa ter ordem estável. */
export async function todas<T>(consulta: (de: number, ate: number) => PromiseLike<Resposta>): Promise<T[]> {
  const saida: T[] = [];
  for (let i = 0; ; i += 1000) {
    const parte = linhas<T>(await consulta(i, i + 999));
    saida.push(...parte);
    if (parte.length < 1000) return saida;
  }
}

export const configuracao = cache(async () => uma<Configuracao>(await (await banco()).from("configuracoes").select("*").single())!);
export const contas = cache(async () => linhas<Conta>(await (await banco()).from("v_contas").select("*").order("ordem").order("nome")));
export const categorias = cache(async () => linhas<Categoria>(await (await banco()).from("categorias").select("*").order("nome")));
export const equipe = cache(async () => linhas<Profissional>(await (await banco()).from("profissionais").select("*").order("ordem").order("nome")));
export const caixinhas = cache(async () => linhas<Caixinha>(await (await banco()).from("caixinhas").select("*").order("sigla")));
export const parametrosDo = cache(async (mes: string) => {
  const p = uma<Parametros & { rateio_parceiro: number; vigencia: string }>(await (await banco()).from("parametros").select("*").lte("vigencia", mes).order("vigencia", { ascending: false }).limit(1).maybeSingle());
  if (!p) throw new Error("Nenhuma regra de cálculo cadastrada para este mês.");
  return p;
});
export const ultimoFechado = cache(async () => uma<{ competencia: string }>(await (await banco()).from("fechamentos").select("competencia").order("competencia", { ascending: false }).limit(1).maybeSingle())?.competencia ?? null);

const CAMPOS_RECEBIMENTO = "*, clientes(nome, documento), notas(numero), recebimento_distribuicao(*), recebimento_repasses(*)";
export async function recebimentosDoMes(mes: string) {
  const db = await banco();
  return todas<Recebimento>((a, b) => db.from("recebimentos").select(CAMPOS_RECEBIMENTO).eq("competencia", mes).order("data").order("id").range(a, b));
}
export async function recebimento(id: string) {
  return uma<Recebimento>(await (await banco()).from("recebimentos").select(CAMPOS_RECEBIMENTO).eq("id", id).maybeSingle());
}
export async function despesasDoMes(mes: string) {
  const db = await banco();
  return todas<Despesa>((a, b) => db.from("despesas").select("*, categorias(nome, grupo)").eq("competencia", mes).order("vencimento").order("id").range(a, b));
}
export async function movimentosDa(conta: string, de: string, ate: string) {
  const db = await banco();
  return todas<Movimento>((a, b) => db.from("movimentos").select("*").eq("conta_id", conta).gte("data", de).lte("data", ate).order("data").order("criado_em").order("id").range(a, b));
}

/** Despesa que pesa no resultado: exclui distribuição de lucros e dinheiro de terceiros. */
export const pesaNoFator = (d: Despesa) => !["distribuicao", "repasses"].includes(d.categorias.grupo);

/** Tudo que o fechamento de um mês precisa, já calculado. */
export async function calcularMes(mes: string, fatorManual?: number | null) {
  const db = await banco();
  const [parametros, recebimentos, despesas, profissionais, potes, cotas, ajustes] = await Promise.all([
    parametrosDo(mes), recebimentosDoMes(mes), despesasDoMes(mes), equipe(), caixinhas(),
    db.from("caixinha_cotas").select("*").then((r) => linhas<Cota>(r)),
    db.from("ajustes_folha").select("*").eq("competencia", mes).order("criado_em").then((r) => linhas<Ajuste & { id: string }>(r)),
  ]);
  const pagas = despesas.filter((d) => d.pago_em && pesaNoFator(d));
  const abertas = despesas.filter((d) => !d.pago_em && pesaNoFator(d));
  const receita = soma(recebimentos.filter((r) => r.conta_receita), (r) => r.valor);
  const proprias = soma(pagas, (d) => d.valor - d.valor_parceiro);
  const doParceiro = soma(pagas, (d) => d.valor_parceiro);
  const fator = calcularFator(parametros, receita, proprias, doParceiro);
  const aplicado = fatorManual ?? fator.sugerido;
  const calculo = calcularComissoes({
    mes, parametros, fator: aplicado, profissionais, caixinhas: potes, cotas, ajustes,
    recebimentos: recebimentos.map((r) => ({
      id: r.id, cliente: r.clientes.nome, data: r.data, area: r.area, valor: r.valor, conta_comissao: r.conta_comissao, percentual_final: r.importado,
      repasses: r.recebimento_repasses, distribuicao: r.recebimento_distribuicao,
    })),
  });
  return { mes, parametros, recebimentos, despesas, pagas, abertas, profissionais, receita, proprias, doParceiro, fator, aplicado, ajustes, ...calculo };
}

/** Saldo da conta no fim de um dia. */
export async function saldoEm(conta: Conta, dia: string) {
  if (dia < conta.data_saldo) return 0;
  const m = await movimentosDa(conta.id, conta.data_saldo, dia);
  return centavos(Number(conta.saldo_inicial) + soma(m, (x) => x.valor));
}

export type FechamentoMes = { id: string; competencia: string; receita: number; despesas: number; despesas_parceiro: number; fator: number; fator_calculado: number; motivo_fator: string | null; total_comissoes: number; total_salarios: number; fechado_em: string; detalhe: { folhas: import("./calculo").Folha[]; potes: import("./calculo").PotCaixinha[] } };
export async function fechamentoDe(mes: string) {
  return uma<FechamentoMes>(await (await banco()).from("fechamentos").select("*").eq("competencia", mes).maybeSingle());
}
export { fimDoMes };
