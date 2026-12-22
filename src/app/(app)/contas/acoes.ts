"use server";

import { c, conferir, executar, ler, z, type Resultado } from "@/lib/acao";

export async function transferir(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const d = ler(z.object({ origem: c.id("conta de origem"), destino: c.id("conta de destino"), data: c.data("data"), valor: c.valor("valor"), descricao: c.texto("descrição") }), form);
    conferir(await db.rpc("transferir", { p_origem: d.origem, p_destino: d.destino, p_data: d.data, p_valor: d.valor, p_descricao: d.descricao }));
    return "Transferência registrada.";
  });
}
export async function lancarMovimento(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { linha_id, sentido, ...d } = ler(z.object({ conta_id: c.id("conta"), data: c.data("data"), valor: c.valor("valor"), sentido: z.enum(["entrada", "saida"]), favorecido: c.textoOpcional, descricao: c.texto("descrição"), linha_id: c.idOpcional }), form);
    const m = conferir(await db.from("movimentos").insert({ ...d, valor: sentido === "saida" ? -d.valor : d.valor, categoria: "Outros movimentos" }).select("id").single())!;
    if (linha_id) conferir(await db.rpc("conciliar", { p_linha: linha_id, p_movimentos: [m.id] }));
    return "Movimento registrado. Ele aparece no espelho da conta, mas não entra na receita nem nas despesas.";
  });
}
export async function excluirMovimento(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id } = ler(z.object({ id: c.id("movimento") }), form);
    const m = conferir(await db.from("movimentos").select("transferencia_id").eq("id", id).single())!;
    const base = db.from("movimentos").delete().is("recebimento_id", null).is("despesa_id", null).is("custa_id", null).is("parceiro_id", null);
    conferir(await (m.transferencia_id ? base.eq("transferencia_id", m.transferencia_id) : base.eq("id", id)));
    return m.transferencia_id ? "Transferência excluída das duas contas." : "Movimento excluído.";
  });
}
