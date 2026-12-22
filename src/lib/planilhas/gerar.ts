import "server-only";
import { calcularMes, caixinhas, configuracao, contas, despesasDoMes, equipe, fechamentoDe, movimentosDa, parametrosDo, recebimentosDoMes, saldoEm, todas } from "../dados";
import { fimDoMes, hoje, nomeArquivo, somaDias } from "../formato";
import { banco } from "../supabase/servidor";
import type { Conta, Nota } from "../tipos";
import { planilhaComissoes, planilhaDespesas, planilhaEspelho, planilhaNotasAbertas, planilhaReceita } from "./relatorios";

export type Arquivo = { nome: string; conteudo: Buffer };
const m = (mes: string) => mes.slice(0, 7);

export async function gerarReceita(mes: string): Promise<Arquivo> {
  const [rs, eq, cx, cfg] = await Promise.all([recebimentosDoMes(mes), equipe(), caixinhas(), configuracao()]);
  return { nome: `receita-${m(mes)}.xlsx`, conteudo: await planilhaReceita(mes, rs, new Map([...eq, ...cx].map((x) => [x.id, x.sigla])), cfg.escritorio_nome) };
}
export async function gerarDespesas(mes: string): Promise<Arquivo> {
  const [ds, cfg] = await Promise.all([despesasDoMes(mes), configuracao()]);
  return { nome: `despesas-${m(mes)}.xlsx`, conteudo: await planilhaDespesas(mes, ds, cfg.escritorio_nome, cfg.parceiro_nome) };
}
export async function gerarEspelho(conta: Conta, mes: string): Promise<Arquivo> {
  const comecaAqui = conta.data_saldo > somaDias(mes, -1);
  const de = comecaAqui && conta.data_saldo <= fimDoMes(mes) ? conta.data_saldo : mes;
  const abertura = de !== mes || conta.data_saldo === mes ? conta.saldo_inicial : await saldoEm(conta, somaDias(mes, -1));
  return { nome: `espelho-${nomeArquivo(conta.nome)}-${m(mes)}.xlsx`, conteudo: await planilhaEspelho(conta, de, fimDoMes(mes), abertura, await movimentosDa(conta.id, de, fimDoMes(mes))) };
}
export async function gerarComissoes(mes: string): Promise<Arquivo> {
  const fechado = await fechamentoDe(mes);
  const par = await parametrosDo(mes);
  if (fechado) return { nome: `salarios-e-comissoes-${m(mes)}.xlsx`, conteudo: await planilhaComissoes(mes, fechado.detalhe.folhas, fechado.detalhe.potes, par, fechado.fator, false) };
  const c = await calcularMes(mes);
  return { nome: `salarios-e-comissoes-previa-${m(mes)}.xlsx`, conteudo: await planilhaComissoes(mes, c.folhas, c.potes, par, c.aplicado, true) };
}
export async function gerarNotasAbertas(): Promise<Arquivo> {
  const db = await banco();
  const notas = await todas<Nota>((a, b) => db.from("v_notas").select("*").in("situacao", ["em_aberto", "parcial"]).order("emissao").order("id").range(a, b));
  return { nome: `notas-em-aberto-${hoje()}.xlsx`, conteudo: await planilhaNotasAbertas(notas, hoje()) };
}
export const contaPorId = async (id: string) => (await contas()).find((x) => x.id === id);
