"use server";

import { Aviso, c, conferir, executar, ler, z, type Resultado } from "@/lib/acao";

export async function registrarNota(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const d = ler(z.object({ cliente_id: c.id("cliente"), contrato_id: c.idOpcional, titulo_id: c.idOpcional, recebimento_id: c.idOpcional, numero: c.texto("número da nota"), emissao: c.data("emissão"), valor: c.valor("valor"), referencia: c.textoOpcional }), form);
    const arquivo = form.get("arquivo");
    let caminho: string | null = null;
    if (arquivo instanceof File && arquivo.size) {
      if (arquivo.type !== "application/pdf") throw new Aviso("O arquivo da nota precisa ser PDF.");
      if (arquivo.size > 4 * 1024 * 1024) throw new Aviso("O PDF passa de 4 MB.");
      caminho = `${d.cliente_id}/${crypto.randomUUID()}.pdf`;
    }
    const { titulo_id, recebimento_id, ...nota } = d;
    const nova = conferir(await db.from("notas").insert({ ...nota, arquivo: null }).select("id").single())!;
    try {
      if (titulo_id) conferir(await db.from("titulos").update({ nota_id: nova.id }).eq("id", titulo_id));
      if (recebimento_id) conferir(await db.from("recebimentos").update({ nota_id: nova.id, recibo: false }).eq("id", recebimento_id).select("id").single());
    } catch (e) {
      await db.from("notas").delete().eq("id", nova.id);
      throw e;
    }
    if (caminho) {
      const { error } = await db.storage.from("documentos").upload(caminho, arquivo as File, { contentType: "application/pdf" });
      if (error) return "Nota registrada, mas o PDF não subiu. Anexe-o pela ficha do cliente.";
      conferir(await db.from("documentos").insert({ cliente_id: d.cliente_id, contrato_id: d.contrato_id, tipo: "nota", nome: `NF ${d.numero}.pdf`, caminho, tamanho: (arquivo as File).size }));
      conferir(await db.from("notas").update({ arquivo: caminho }).eq("id", nova.id));
    }
    return `Nota ${d.numero} registrada.`;
  });
}
export async function marcarRecibo(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id } = ler(z.object({ id: c.id("recebimento") }), form);
    conferir(await db.from("recebimentos").update({ recibo: true }).eq("id", id).select("id").single());
    return "Marcado como recibo.";
  });
}
export async function cancelarNota(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id } = ler(z.object({ id: c.id("nota") }), form);
    const { count } = await db.from("recebimentos").select("id", { count: "exact", head: true }).eq("nota_id", id);
    if (count) throw new Aviso("Há um recebimento ligado a esta nota. Edite o recebimento e troque a nota antes de cancelar.");
    conferir(await db.from("notas").update({ cancelada: true }).eq("id", id));
    conferir(await db.from("titulos").update({ nota_id: null, enviado_em: null }).eq("nota_id", id));
    return "Nota cancelada. A parcela voltou para a fila de emissão.";
  });
}
