"use server";

import { Aviso, c, conferir, executar, ler, z, type Resultado } from "@/lib/acao";

export async function salvarAcerto(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { mes, ...d } = ler(z.object({ mes: c.mes, tipo: z.enum(["adicional", "credito", "recebido"]), descricao: c.texto("descrição"), valor: c.valor("valor"), data: c.dataOpcional, conta_id: c.idOpcional }), form);
    if (d.tipo === "recebido" && (!d.data || !d.conta_id)) throw new Aviso("Informe a data e a conta em que o dinheiro entrou.");
    if (d.tipo !== "recebido") { d.data = null; d.conta_id = null; }
    conferir(await db.from("parceiro_lancamentos").insert({ ...d, competencia: mes }));
    return d.tipo === "recebido" ? "Reembolso registrado e lançado na conta." : "Lançamento incluído no acerto.";
  });
}
export async function excluirAcerto(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    conferir(await db.from("parceiro_lancamentos").delete().eq("id", ler(z.object({ id: c.id("lançamento") }), form).id));
    return "Lançamento excluído.";
  });
}
