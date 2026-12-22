"use server";

import { c, conferir, executar, ler, z, type Resultado } from "@/lib/acao";

export async function salvarTarefa(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id, ...d } = ler(z.object({ id: c.idOpcional, titulo: c.texto("tarefa"), descricao: c.textoOpcional, vencimento: c.data("prazo"), prioridade: z.enum(["baixa", "normal", "alta"]), responsavel_id: c.idOpcional, cliente_id: c.idOpcional }), form);
    conferir(id ? await db.from("tarefas").update(d).eq("id", id) : await db.from("tarefas").insert(d));
    return id ? "Tarefa atualizada." : "Tarefa criada.";
  });
}
export async function concluirTarefa(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id, feita } = ler(z.object({ id: c.id("tarefa"), feita: c.marcado }), form);
    conferir(await db.from("tarefas").update({ concluida_em: feita ? new Date().toISOString() : null }).eq("id", id));
    return feita ? "Tarefa concluída." : "Tarefa reaberta.";
  });
}
export async function excluirTarefa(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    conferir(await db.from("tarefas").delete().eq("id", ler(z.object({ id: c.id("tarefa") }), form).id));
    return "Tarefa excluída.";
  });
}
