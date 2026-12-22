"use server";

import { Aviso, c, conferir, executar, ler, z, type Resultado } from "@/lib/acao";
import { categorias } from "@/lib/dados";
import { aplicar, pendentesDa } from "@/lib/extrato-servidor";
import { dataCurta, plural, reais } from "@/lib/formato";
import { chaveProposta, propor } from "@/lib/propostas";

const Itens = z.array(z.object({ linha: z.uuid(), chave: z.string().max(4000).optional(), cliente_id: z.uuid().optional(), categoria_id: z.uuid().optional(), descricao: z.string().trim().min(1, "Descreva a despesa.").max(300).optional() })).min(1, "Marque pelo menos uma linha.").max(400);

/**
 * Confirma várias linhas do extrato de uma vez. A proposta é refeita aqui no servidor: se algo mudou
 * desde que a tela abriu, a linha é pulada em vez de gravar algo diferente do que a pessoa viu.
 */
export async function confirmarPropostas(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { conta_id, itens } = ler(z.object({ conta_id: c.id("conta"), itens: z.string().transform((t) => JSON.parse(t)).pipe(Itens) }), form);
    const conta = conferir(await db.from("contas").select("id, tipo").eq("id", conta_id).single())!;
    const { linhas, contexto } = await pendentesDa(db, conta);
    const propostas = propor(linhas, contexto);
    const diretas = propor(linhas.filter((l) => itens.some((i) => i.linha === l.id && i.cliente_id)), contexto, new Map(itens.flatMap((i) => (i.cliente_id ? [[i.linha, i.cliente_id] as [string, string]] : []))));
    let feitas = 0, mudaram = 0;
    const erros: string[] = [];
    for (const i of itens) {
      const l = linhas.find((x) => x.id === i.linha);
      let p = i.cliente_id ? diretas.get(i.linha) : propostas.get(i.linha);
      if (i.categoria_id && l && l.valor < 0) p = { tipo: "despesa", confianca: "certa", texto: "", motivo: "", descricao: i.descricao ?? l.historico, fornecedor: null, categoria_id: i.categoria_id, parte_parceiro: (await categorias()).find((x) => x.id === i.categoria_id)?.percentual_parceiro ?? 0 };
      else if (p && !i.cliente_id && chaveProposta(p) !== i.chave) p = undefined;
      if (!l || !p) { mudaram++; continue; }
      try { await aplicar(db, l, p); feitas++; } catch (e) { if (!(e instanceof Aviso)) console.error(e); erros.push(`${dataCurta(l.data)}, ${reais(l.valor)}: ${e instanceof Aviso ? e.message : "não foi possível lançar"}`); }
    }
    const resto = [mudaram > 0 && `${plural(mudaram, "linha mudou", "linhas mudaram")} enquanto a tela estava aberta; confira de novo.`, ...erros.slice(0, 4)].filter(Boolean).join(" ");
    if (!feitas) throw new Aviso(resto || "Nada foi lançado.");
    return `${plural(feitas, "linha resolvida", "linhas resolvidas")}.${resto ? ` ${resto}` : ""}`;
  });
}
export async function conciliarLinha(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const d = ler(z.object({ linha_id: c.id("linha"), movimentos: z.string().transform((t) => t.split(",").filter(Boolean)).pipe(z.array(z.uuid()).min(1, "Marque o lançamento que corresponde.")) }), form);
    conferir(await db.rpc("conciliar", { p_linha: d.linha_id, p_movimentos: d.movimentos }));
    return "Conciliado.";
  });
}
/** Dá baixa numa conta a pagar usando a data e o valor do banco. */
export async function pagarPeloExtrato(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const d = ler(z.object({ linha_id: c.id("linha"), despesa_id: c.id("despesa") }), form);
    const l = conferir(await db.from("extrato_linhas").select("data, valor, conta_id").eq("id", d.linha_id).single())!;
    const x = conferir(await db.from("despesas").select("valor, valor_parceiro, fechamento_id, pago_em").eq("id", d.despesa_id).single())!;
    if (x.pago_em) throw new Aviso("Esta despesa já foi paga.");
    const valor = -l.valor;
    if (valor <= 0) throw new Aviso("Esta linha é uma entrada, não um pagamento.");
    if (x.fechamento_id && valor !== x.valor) throw new Aviso(`O fechamento calculou ${reais(x.valor)} e o banco mostra ${reais(valor)}. Corrija antes de conciliar.`);
    conferir(await db.from("despesas").update({ pago_em: l.data, conta_id: l.conta_id, valor, valor_parceiro: Math.round((x.valor_parceiro / x.valor) * valor * 100) / 100 }).eq("id", d.despesa_id));
    const mov = conferir(await db.from("movimentos").select("id").eq("despesa_id", d.despesa_id).single())!;
    conferir(await db.rpc("conciliar", { p_linha: d.linha_id, p_movimentos: [mov.id] }));
    return "Despesa paga e conciliada.";
  });
}
export async function ignorarLinha(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const d = ler(z.object({ id: c.id("linha"), motivo: c.texto("motivo") }), form);
    conferir(await db.from("extrato_linhas").update({ ignorado: true, motivo: d.motivo }).eq("id", d.id));
    return "Linha ignorada.";
  });
}
export async function desfazerConciliacao(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id } = ler(z.object({ id: c.id("linha") }), form);
    conferir(await db.from("movimentos").update({ extrato_linha_id: null }).eq("extrato_linha_id", id));
    conferir(await db.from("extrato_linhas").update({ ignorado: false, motivo: null }).eq("id", id));
    return "Linha voltou para a lista de pendentes.";
  });
}
