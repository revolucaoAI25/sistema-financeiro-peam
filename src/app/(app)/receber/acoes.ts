"use server";

import { Aviso, c, conferir, executar, ler, z, type Resultado } from "@/lib/acao";
import { receberPeloContrato } from "@/lib/extrato-servidor";
import { plural } from "@/lib/formato";
import { configuracao, uma } from "@/lib/dados";
import { emailConfigurado, enviarEmail, enviarWhatsapp, whatsappConfigurado, type Anexo } from "@/lib/envio";
import { linkEmail, linkWhatsapp } from "@/lib/mensagens";
import type { Titulo } from "@/lib/tipos";

const id = z.object({ id: c.id("parcela") });

export async function enviarMensagem(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const d = ler(z.object({ id: c.id("parcela"), tipo: z.enum(["nota", "lembrete", "cobranca"]), canal: z.enum(["whatsapp", "email", "telefone"]), mensagem: c.texto("mensagem"), anexos: c.textoOpcional }), form);
    const [t, cfg] = [uma<Titulo>(await db.from("v_titulos").select("*").eq("id", d.id).maybeSingle()), await configuracao()];
    if (!t) throw new Aviso("Parcela não encontrada.");
    const registro = { cliente_id: t.cliente_id, titulo_id: t.id, tipo: d.tipo, canal: d.canal, mensagem: d.mensagem };
    const marcar = async () => { if (d.tipo === "nota") conferir(await db.from("titulos").update({ enviado_em: new Date().toISOString() }).eq("id", t.id)); };

    if (d.canal === "telefone") {
      conferir(await db.from("comunicacoes").insert({ ...registro, situacao: "manual" }));
      return "Ligação registrada no histórico.";
    }
    const destino = d.canal === "whatsapp" ? t.whatsapp : t.email;
    if (!destino) throw new Aviso(d.canal === "whatsapp" ? "Este cliente não tem WhatsApp cadastrado." : "Este cliente não tem e-mail cadastrado.");
    const assunto = d.tipo === "nota" ? `Nota fiscal ${t.nota_numero ?? ""} - ${cfg.escritorio_nome}`.replace("  ", " ") : d.tipo === "lembrete" ? `Lembrete de vencimento - ${cfg.escritorio_nome}` : `Pagamento em aberto - ${cfg.escritorio_nome}`;
    if (d.canal === "whatsapp" ? !whatsappConfigurado() : !emailConfigurado()) {
      conferir(await db.from("comunicacoes").insert({ ...registro, situacao: "manual" }));
      await marcar();
      return { ok: "Mensagem pronta na outra janela. Falta apertar enviar.", abrir: d.canal === "whatsapp" ? linkWhatsapp(destino, d.mensagem) : linkEmail(destino, assunto, d.mensagem) };
    }
    const anexos: Anexo[] = [];
    const ids = (d.anexos ?? "").split(",").filter(Boolean);
    if (ids.length) {
      const docs = conferir(await db.from("documentos").select("nome, caminho").in("id", ids).eq("cliente_id", t.cliente_id)) ?? [];
      for (const doc of docs) {
        const { data, error } = await db.storage.from("documentos").download(doc.caminho);
        if (error) throw new Aviso(`Não foi possível abrir o anexo ${doc.nome}. Nada foi enviado.`);
        anexos.push({ nome: doc.nome, tipo: data.type, conteudo: Buffer.from(await data.arrayBuffer()) });
      }
    }
    try {
      if (d.canal === "whatsapp") await enviarWhatsapp(destino, d.mensagem, anexos);
      else await enviarEmail(destino, assunto, d.mensagem, anexos);
    } catch (e) {
      const erro = e instanceof Error ? e.message : "Falha no envio";
      conferir(await db.from("comunicacoes").insert({ ...registro, situacao: "falhou", erro: erro.slice(0, 500) }));
      throw new Aviso(`A mensagem não saiu. ${d.canal === "whatsapp" ? erro : "Confira o e-mail do cliente e a configuração de envio."}`);
    }
    conferir(await db.from("comunicacoes").insert(registro));
    await marcar();
    return `Enviado por ${d.canal === "whatsapp" ? "WhatsApp" : "e-mail"}${anexos.length ? ` com ${anexos.length} ${anexos.length === 1 ? "anexo" : "anexos"}` : ""}.`;
  });
}

export async function gerarMes(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { mes } = ler(z.object({ mes: c.mes }), form);
    const r = conferir(await db.rpc("gerar_mes", { p_mes: mes })) as { titulos: number; despesas: number; tarefas: number };
    return r.titulos + r.despesas + r.tarefas === 0 ? "O mês já estava pronto; nada a criar." : `Criados: ${r.titulos} parcelas, ${r.despesas} despesas fixas e ${r.tarefas} tarefas.`;
  });
}
export async function salvarTitulo(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const d = ler(z.object({ id: c.idOpcional, cliente_id: c.idOpcional, referencia: c.texto("referência"), vencimento: c.data("vencimento"), valor: c.valor("valor"), observacao: c.textoOpcional }), form);
    if (d.id) {
      const atual = conferir(await db.from("titulos").select("valor_pago").eq("id", d.id).single())!;
      if (d.valor < atual.valor_pago) throw new Aviso("O valor não pode ser menor que o já recebido.");
      conferir(await db.from("titulos").update({ referencia: d.referencia, vencimento: d.vencimento, valor: d.valor, observacao: d.observacao }).eq("id", d.id));
      return "Parcela atualizada.";
    }
    if (!d.cliente_id) throw new Aviso("Escolha o cliente.");
    conferir(await db.from("titulos").insert({ cliente_id: d.cliente_id, referencia: d.referencia, vencimento: d.vencimento, valor: d.valor, observacao: d.observacao }));
    return "Cobrança avulsa criada.";
  });
}
export async function cancelarTitulo(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const d = ler(id.extend({ cancelado: c.marcado }), form);
    conferir(await db.from("titulos").update({ cancelado: d.cancelado }).eq("id", d.id));
    return d.cancelado ? "Parcela cancelada. Ela não será mais cobrada." : "Parcela reaberta.";
  });
}

/** Baixa de várias parcelas de uma vez, cada uma com a divisão do seu contrato. */
export async function receberVarias(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const d = ler(z.object({ ids: z.string().transform((t) => t.split(",").filter(Boolean)).pipe(z.array(z.uuid()).min(1, "Marque pelo menos uma parcela.").max(200)), data: c.data("data do recebimento"), conta_id: c.id("conta") }), form);
    const ts = conferir(await db.from("v_titulos").select("id, cliente, cliente_id, contrato_id, saldo").in("id", d.ids).in("situacao", ["aberto", "parcial", "atrasado"])) as { id: string; cliente: string; cliente_id: string; contrato_id: string | null; saldo: number }[];
    let feitas = 0;
    const erros: string[] = [];
    for (const t of ts) {
      try { await receberPeloContrato(db, { cliente_id: t.cliente_id, contrato_id: t.contrato_id, titulo_id: t.id, conta_id: d.conta_id, data: d.data, valor: t.saldo }); feitas++; }
      catch (e) { if (!(e instanceof Aviso)) throw e; erros.push(`${t.cliente}: ${e.message}`); }
    }
    if (!feitas) throw new Aviso(erros[0] ?? "Estas parcelas já foram pagas.");
    return `${plural(feitas, "recebimento lançado", "recebimentos lançados")}.${erros.length ? ` Não entraram: ${erros.join("; ")}` : ""}`;
  });
}
