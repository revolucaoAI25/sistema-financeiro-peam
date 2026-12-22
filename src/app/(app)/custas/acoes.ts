"use server";

import { c, conferir, executar, ler, z, type Resultado } from "@/lib/acao";
import { TIPOS_CUSTA } from "@/lib/rotulos";

export async function salvarCusta(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id, ...d } = ler(z.object({ id: c.idOpcional, cliente_id: c.id("cliente"), conta_id: c.id("conta"), data: c.data("data"), tipo: c.opcao(TIPOS_CUSTA, "tipo"), descricao: c.texto("descrição"), valor: c.valor("valor") }), form);
    conferir(id ? await db.from("custas").update(d).eq("id", id) : await db.from("custas").insert(d));
    return id ? "Lançamento atualizado." : "Lançado na conta do cliente.";
  });
}
export async function excluirCusta(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    conferir(await db.from("custas").delete().eq("id", ler(z.object({ id: c.id("lançamento") }), form).id));
    return "Lançamento excluído.";
  });
}
