"use server";

import { Aviso, c, conferir, executar, ler, z, type Resultado } from "@/lib/acao";
import { mesDe, reais } from "@/lib/formato";
import { AREAS, CLASSIFICACOES, FORMAS } from "@/lib/rotulos";

const esquema = z.object({
  id: c.idOpcional, cliente_id: c.id("cliente"), contrato_id: c.idOpcional, titulo_id: c.idOpcional, conta_id: c.id("conta"), data: c.data("data do recebimento"), valor: c.valor("valor recebido"),
  area: c.opcao(AREAS, "área"), classificacao: c.opcao(CLASSIFICACOES, "classificação"), forma: c.opcao(FORMAS, "forma de pagamento"), comprovante: z.enum(["nota", "recibo", "depois"]), nota_id: c.idOpcional, nota_numero: c.textoOpcional,
  competencia: z.preprocess((v) => v || null, c.mes.nullable()), conta_receita: c.marcado, conta_comissao: c.marcado, observacao: c.textoOpcional, linha_id: c.idOpcional, continuar: c.textoOpcional,
  distribuicao: z.string().transform((t) => JSON.parse(t)).pipe(z.array(z.object({ profissional_id: z.uuid().nullable(), caixinha_id: z.uuid().nullable(), percentual: c.percentual("distribuição"), junto_salario: z.boolean() }))),
  repasses: z.string().transform((t) => JSON.parse(t)).pipe(z.array(z.object({ favorecido: c.texto("quem recebe o repasse"), total: z.number().positive("Informe o valor do repasse."), abate_base: z.boolean(), gera_pagamento: z.boolean() }))),
});

export async function lancarRecebimento(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { comprovante, linha_id, continuar, ...d } = ler(esquema, form);
    if (comprovante === "nota" && !d.nota_id && !d.nota_numero) throw new Aviso("Informe o número da nota, ou marque que ela será emitida depois.");
    if (comprovante !== "nota") { d.nota_id = null; d.nota_numero = null; }
    const distribuicao = d.distribuicao.filter((x) => x.percentual > 0);
    const quem = distribuicao.map((x) => x.profissional_id ?? x.caixinha_id);
    if (new Set(quem).size !== quem.length) throw new Aviso("A mesma pessoa aparece duas vezes na distribuição.");
    if (d.repasses.reduce((t, r) => t + r.total, 0) > d.valor) throw new Aviso("Os repasses somam mais que o valor recebido.");
    const id = conferir(await db.rpc("registrar_recebimento", {
      p: { ...d, competencia: d.competencia ?? mesDe(d.data), recibo: comprovante === "recibo", distribuicao, repasses: d.repasses.map((r) => ({ ...r, valor: Math.round(r.total * 100) / 100 })) },
    })) as string;
    let extra = "";
    if (linha_id) {
      const mov = conferir(await db.from("movimentos").select("id").eq("recebimento_id", id).single())!;
      const r = await db.rpc("conciliar", { p_linha: linha_id, p_movimentos: [mov.id] });
      extra = r.error ? ` Falta conciliar: ${r.error.message}` : " Extrato conciliado.";
    }
    return { ok: `${d.id ? "Recebimento atualizado" : `Recebimento de ${reais(d.valor)} lançado`}.${extra}`, ir: linha_id ? "/conciliacao" : continuar ? `/lancar?data=${d.data}&t=${Date.now()}` : `/receita?mes=${(d.competencia ?? d.data).slice(0, 7)}` };
  });
}
export async function excluirRecebimento(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id } = ler(z.object({ id: c.id("recebimento") }), form);
    conferir(await db.rpc("excluir_recebimento", { p_id: id }));
    return "Recebimento excluído. A parcela voltou a ficar em aberto.";
  });
}
