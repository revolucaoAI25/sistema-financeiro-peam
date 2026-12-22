import "server-only";
import { Aviso, conferir } from "./acao";
import { valorRepasse } from "./calculo";
import { configuracao, linhas as varias, parametrosDo, todas } from "./dados";
import { centavos, mesDe, reais, somaDias, somaMes } from "./formato";
import type { LinhaBanco } from "./conciliacao";
import { formaDoHistorico, propor, type Contexto, type Proposta } from "./propostas";
import type { banco } from "./supabase/servidor";
import type { Contrato, Movimento, Titulo } from "./tipos";

type Db = Awaited<ReturnType<typeof banco>>;
export type LinhaPendente = LinhaBanco & { conta_id: string };

/** Linhas sem par de uma conta e tudo que ajuda a dizer o que cada uma é. */
export async function pendentesDa(db: Db, conta: { id: string; tipo: string }): Promise<{ linhas: LinhaPendente[]; contexto: Contexto; livres: Movimento[] }> {
  const brutas = await todas<LinhaPendente & { movimentos: { id: string }[] }>((a, b) => db.from("extrato_linhas").select("id, conta_id, data, valor, historico, movimentos(id)").eq("conta_id", conta.id).eq("ignorado", false).order("data").order("id").range(a, b));
  const linhas = brutas.filter((l) => !l.movimentos.length).map(({ id, conta_id, data, valor, historico }) => ({ id, conta_id, data, valor, historico }));
  const livres = linhas.length ? await todas<Movimento>((a, b) => db.from("movimentos").select("*").eq("conta_id", conta.id).is("extrato_linha_id", null).gte("data", somaDias(linhas[0].data, -45)).order("data").order("id").range(a, b)) : [];
  const cfg = await configuracao();
  const contexto: Contexto = { movimentos: livres, clientes: [], contratos: [], titulos: [], despesas: [], passado: [], parceiro: cfg.parceiro_nome };
  // Na conta de custas o dinheiro é dos clientes: nada ali vira receita ou despesa do escritório.
  if (!linhas.length || conta.tipo === "custas") return { linhas, contexto, livres };
  type Antes = { historico: string; movimentos: { recebimentos: { cliente_id: string } | null; despesas: { descricao: string; fornecedor: string | null; categoria_id: string; valor: number; valor_parceiro: number; fechamento_id: string | null; recebimento_id: string | null } | null }[] };
  const [clientes, contratos, titulos, despesas, passado] = await Promise.all([
    todas<Contexto["clientes"][number]>((a, b) => db.from("clientes").select("id, nome, documento").order("nome").order("id").range(a, b)),
    todas<Contexto["contratos"][number]>((a, b) => db.from("contratos").select("id, cliente_id, titulo, valor_parcela").eq("status", "ativo").order("criado_em", { ascending: false }).order("id").range(a, b)),
    todas<Titulo>((a, b) => db.from("v_titulos").select("id, cliente_id, contrato_id, referencia, vencimento, saldo").in("situacao", ["aberto", "parcial", "atrasado"]).order("vencimento").order("id").range(a, b)),
    todas<Contexto["despesas"][number]>((a, b) => db.from("despesas").select("id, descricao, fornecedor, valor, vencimento").is("pago_em", null).order("vencimento").order("id").range(a, b)),
    db.from("extrato_linhas").select("historico, movimentos!inner(recebimentos(cliente_id), despesas(descricao, fornecedor, categoria_id, valor, valor_parceiro, fechamento_id, recebimento_id))").eq("conta_id", conta.id).order("data", { ascending: false }).limit(1000).then((r) => varias<Antes>(r)),
  ]);
  return {
    linhas, livres,
    contexto: {
      ...contexto, clientes, contratos, titulos, despesas,
      passado: passado.filter((p) => p.movimentos.length === 1).map((p) => {
        const { recebimentos: r, despesas: d } = p.movimentos[0];
        // Repasse, salário e comissão têm origem própria; não se repetem como despesa solta.
        return { historico: p.historico, cliente_id: r?.cliente_id ?? null, despesa: d && !d.fechamento_id && !d.recebimento_id ? { descricao: d.descricao, fornecedor: d.fornecedor, categoria_id: d.categoria_id, parte_parceiro: Math.round((d.valor_parceiro / d.valor) * 1e4) / 1e4 } : null };
      }),
    },
  };
}

const casar = async (db: Db, l: LinhaPendente, movimentos: string[]) => conferir(await db.rpc("conciliar", { p_linha: l.id, p_movimentos: movimentos }));
const movimentoDe = async (db: Db, campo: "recebimento_id" | "despesa_id" | "parceiro_id", id: string) => conferir(await db.from("movimentos").select("id").eq(campo, id).single())!.id as string;

/** Lança um recebimento com a divisão, os repasses, a área e a nota que já estão no contrato e na parcela. */
export async function receberPeloContrato(db: Db, r: { cliente_id: string; contrato_id: string | null; titulo_id: string | null; conta_id: string; data: string; valor: number; forma?: string }) {
  const k = r.contrato_id ? (conferir(await db.from("contratos").select("*, contrato_distribuicao(*), contrato_repasses(*)").eq("id", r.contrato_id).single()) as Contrato) : null;
  const t = r.titulo_id ? (conferir(await db.from("titulos").select("nota_id").eq("id", r.titulo_id).single()) as { nota_id: string | null }) : null;
  const { area } = conferir(await db.from("clientes").select("area").eq("id", r.cliente_id).single())!;
  const { imposto } = await parametrosDo(mesDe(r.data));
  return conferir(await db.rpc("registrar_recebimento", { p: {
    cliente_id: r.cliente_id, contrato_id: r.contrato_id, titulo_id: r.titulo_id, conta_id: r.conta_id, data: r.data, competencia: mesDe(r.data), valor: r.valor, area: k?.area ?? area, classificacao: k?.classificacao ?? "honorarios", forma: r.forma ?? k?.forma ?? "pix",
    nota_id: t?.nota_id ?? null, recibo: !t?.nota_id && !!k && !k.emite_nota, conta_receita: true, conta_comissao: true,
    distribuicao: (k?.contrato_distribuicao ?? []).map(({ profissional_id, caixinha_id, percentual, junto_salario }) => ({ profissional_id, caixinha_id, percentual, junto_salario })),
    repasses: (k?.contrato_repasses ?? []).map((x) => ({ favorecido: x.favorecido, valor: valorRepasse(x, r.valor, imposto), abate_base: x.abate_base, gera_pagamento: x.gera_pagamento })),
  } })) as string;
}

/** Transforma a proposta confirmada em lançamento e casa com a linha do banco. */
export async function aplicar(db: Db, l: LinhaPendente, p: Proposta) {
  if (p.tipo === "lancado") return casar(db, l, p.movimentos);
  if (p.tipo === "receber") {
    const id = await receberPeloContrato(db, { ...p, conta_id: l.conta_id, data: l.data, valor: l.valor, forma: formaDoHistorico(l.historico) });
    try { await casar(db, l, [await movimentoDe(db, "recebimento_id", id)]); } catch (e) { await db.rpc("excluir_recebimento", { p_id: id }); throw e; }
    return;
  }
  const valor = centavos(-l.valor);
  if (p.tipo === "pagar") {
    const ds = conferir(await db.from("despesas").select("id, valor, valor_parceiro, fechamento_id").in("id", p.despesas).is("pago_em", null)) as { id: string; valor: number; valor_parceiro: number; fechamento_id: string | null }[];
    if (ds.length !== p.despesas.length) throw new Aviso("A conta já foi paga ou excluída.");
    const total = centavos(ds.reduce((t, d) => t + d.valor, 0));
    if (total !== valor && (ds.length > 1 || ds[0].fechamento_id)) throw new Aviso(`O previsto é ${reais(total)} e o banco mostra ${reais(valor)}.`);
    for (const d of ds) conferir(await db.from("despesas").update({ pago_em: l.data, conta_id: l.conta_id, ...(ds.length === 1 ? { valor, valor_parceiro: centavos((d.valor_parceiro / d.valor) * valor) } : {}) }).eq("id", d.id));
    const movs = conferir(await db.from("movimentos").select("id").in("despesa_id", p.despesas))!;
    try { await casar(db, l, movs.map((m) => m.id)); } catch (e) { await db.from("despesas").update({ pago_em: null, conta_id: null }).in("id", p.despesas); throw e; }
    return;
  }
  if (p.tipo === "despesa") {
    const { id } = conferir(await db.from("despesas").insert({ descricao: p.descricao, fornecedor: p.fornecedor, categoria_id: p.categoria_id, valor, valor_parceiro: centavos(valor * p.parte_parceiro), vencimento: l.data, pago_em: l.data, conta_id: l.conta_id, forma: formaDoHistorico(l.historico) }).select("id").single())!;
    try { await casar(db, l, [await movimentoDe(db, "despesa_id", id)]); } catch (e) { await db.from("despesas").delete().eq("id", id); throw e; }
    return;
  }
  if (p.tipo === "movimento") {
    const { id } = conferir(await db.from("movimentos").insert({ conta_id: l.conta_id, data: l.data, valor: l.valor, favorecido: "Tarifas bancárias", descricao: p.descricao, categoria: p.categoria }).select("id").single())!;
    try { await casar(db, l, [id]); } catch (e) { await db.from("movimentos").delete().eq("id", id); throw e; }
    return;
  }
  // O reembolso do parceiro cobre as despesas do mês anterior.
  const { id } = conferir(await db.from("parceiro_lancamentos").insert({ tipo: "recebido", descricao: "Reembolso recebido", valor: l.valor, data: l.data, conta_id: l.conta_id, competencia: somaMes(mesDe(l.data), -1) }).select("id").single())!;
  try { await casar(db, l, [await movimentoDe(db, "parceiro_id", id)]); } catch (e) { await db.from("parceiro_lancamentos").delete().eq("id", id); throw e; }
}

/** Casa sozinho só o que já estava lançado e não deixa dúvida. */
export async function conciliarCertas(db: Db, conta: { id: string; tipo: string }) {
  const { linhas, contexto } = await pendentesDa(db, conta);
  let feitas = 0;
  for (const [id, p] of propor(linhas, contexto)) if (p.tipo === "lancado" && p.confianca === "certa") { await casar(db, linhas.find((l) => l.id === id)!, p.movimentos); feitas++; }
  return { feitas, pendentes: linhas.length - feitas };
}
