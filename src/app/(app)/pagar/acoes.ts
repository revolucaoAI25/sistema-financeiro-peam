"use server";

import { Aviso, c, conferir, executar, ler, z, type Resultado } from "@/lib/acao";
import { diaNoMes, mesDe, reais, somaMes } from "@/lib/formato";
import { FORMAS } from "@/lib/rotulos";

const campos = { descricao: c.texto("descrição"), fornecedor: c.textoOpcional, categoria_id: c.id("categoria"), valor: c.valor("valor"), valor_parceiro: c.valorOpcional("parte do parceiro"), forma: c.opcao(FORMAS, "forma de pagamento") };

export async function salvarDespesa(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id, parcelas, pago, linha_id, ...d } = ler(z.object({ id: c.idOpcional, ...campos, vencimento: c.data("vencimento"), pago: c.marcado, pago_em: c.dataOpcional, conta_id: c.idOpcional, observacao: c.textoOpcional, parcelas: z.preprocess((v) => v || 1, c.inteiro("parcelas", 1, 60)), linha_id: c.idOpcional }), form);
    if (d.valor_parceiro > d.valor) throw new Aviso("A parte do parceiro não pode passar do valor da despesa.");
    if (pago) { d.pago_em ??= d.vencimento; if (!d.conta_id) throw new Aviso("Escolha a conta de onde saiu o dinheiro."); } else { d.pago_em = null; d.conta_id = null; }
    if (id) {
      conferir(await db.from("despesas").update(d).eq("id", id).select("id").single());
      return "Despesa atualizada.";
    }
    const mes = mesDe(d.vencimento), dia = Number(d.vencimento.slice(8));
    const linhas = Array.from({ length: parcelas }, (_, i) => ({ ...d, vencimento: i ? diaNoMes(somaMes(mes, i), dia) : d.vencimento, ...(i ? { pago_em: null, conta_id: null } : {}), ...(parcelas > 1 ? { parcela: i + 1, total_parcelas: parcelas } : {}) }));
    const novas = conferir(await db.from("despesas").insert(linhas).select("id")) ?? [];
    if (linha_id) {
      const mov = conferir(await db.from("movimentos").select("id").eq("despesa_id", novas[0].id).single())!;
      conferir(await db.rpc("conciliar", { p_linha: linha_id, p_movimentos: [mov.id] }));
      return { ok: "Despesa lançada e conciliada.", ir: "/conciliacao" };
    }
    return parcelas > 1 ? `${parcelas} parcelas de ${reais(d.valor)} criadas.` : "Despesa lançada.";
  });
}
export async function pagarDespesa(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id, ...d } = ler(z.object({ id: c.id("despesa"), pago_em: c.data("data do pagamento"), conta_id: c.id("conta"), valor: c.valor("valor pago") }), form);
    const atual = conferir(await db.from("despesas").select("valor, valor_parceiro, fechamento_id").eq("id", id).single())!;
    if (atual.fechamento_id && d.valor !== atual.valor) throw new Aviso("Este valor vem do fechamento do mês. Para mudar, reabra o fechamento.");
    // Valor pago diferente do previsto: a parte do parceiro acompanha na mesma proporção.
    const valor_parceiro = Math.round((atual.valor_parceiro / atual.valor) * d.valor * 100) / 100;
    conferir(await db.from("despesas").update({ ...d, valor_parceiro }).eq("id", id));
    return "Pagamento registrado.";
  });
}
export async function pagarVarias(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const d = ler(z.object({ ids: z.string().transform((t) => t.split(",").filter(Boolean)).pipe(z.array(z.uuid()).min(1, "Marque pelo menos uma despesa.")), pago_em: c.data("data do pagamento"), conta_id: c.id("conta") }), form);
    conferir(await db.from("despesas").update({ pago_em: d.pago_em, conta_id: d.conta_id }).in("id", d.ids).is("pago_em", null));
    return `${d.ids.length} pagamentos registrados.`;
  });
}
export async function desfazerPagamento(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id } = ler(z.object({ id: c.id("despesa") }), form);
    conferir(await db.from("despesas").update({ pago_em: null, conta_id: null }).eq("id", id));
    return "Pagamento desfeito. A despesa voltou para a lista.";
  });
}
export async function excluirDespesa(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id } = ler(z.object({ id: c.id("despesa") }), form);
    const d = conferir(await db.from("despesas").select("fechamento_id, recebimento_id").eq("id", id).single())!;
    if (d.fechamento_id) throw new Aviso("Este pagamento vem do fechamento do mês. Para tirar, reabra o fechamento.");
    if (d.recebimento_id) throw new Aviso("Este repasse vem de um recebimento. Edite o recebimento para mudar.");
    conferir(await db.from("despesas").delete().eq("id", id));
    return "Despesa excluída.";
  });
}
export async function salvarRecorrente(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id, ...d } = ler(z.object({ id: c.idOpcional, ...campos, dia_vencimento: c.inteiro("dia do vencimento", 1, 31), valor_variavel: c.marcado, inicio: c.data("início"), fim: c.dataOpcional }), form);
    if (d.valor_parceiro > d.valor) throw new Aviso("A parte do parceiro não pode passar do valor da despesa.");
    conferir(id ? await db.from("recorrentes").update(d).eq("id", id) : await db.from("recorrentes").insert(d));
    return id ? "Despesa fixa atualizada. Vale para os próximos meses gerados." : "Despesa fixa criada. Ela entra quando o mês for gerado.";
  });
}
export async function situacaoRecorrente(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id, ativo } = ler(z.object({ id: c.id("despesa fixa"), ativo: c.marcado }), form);
    conferir(await db.from("recorrentes").update({ ativo }).eq("id", id));
    return ativo ? "Reativada." : "Desativada. Não será mais gerada.";
  });
}
