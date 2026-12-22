"use server";

import { Aviso, c, conferir, executar, ler, z, type Resultado } from "@/lib/acao";
import { digitos, documentoValido, lerValor } from "@/lib/formato";
import { AREAS, CANAIS, CLASSIFICACOES, FORMAS, MODALIDADES, TIPOS_CLIENTE, TIPOS_DOCUMENTO } from "@/lib/rotulos";

const cliente = z.object({
  id: c.idOpcional, nome: c.texto("nome"), tipo: c.opcao(TIPOS_CLIENTE, "tipo"), documento: c.textoOpcional, area: c.opcao(AREAS, "área"), contato: c.textoOpcional,
  email: z.preprocess((v) => (v === "" ? null : v), z.email("E-mail inválido.").nullable()), whatsapp: c.textoOpcional, telefone: c.textoOpcional, cep: c.textoOpcional, endereco: c.textoOpcional, cidade: c.textoOpcional, uf: c.textoOpcional,
  nota_antecipada: c.marcado, exige_boleto: c.marcado, exige_relatorio: c.marcado, exige_cnd: c.marcado, canal: c.opcao(CANAIS, "canal"), observacoes: c.textoOpcional,
});

export async function salvarCliente(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id, ...d } = ler(cliente, form);
    if (d.documento && !documentoValido(d.documento)) throw new Aviso("CPF ou CNPJ inválido. Confira os números.");
    if (d.documento) d.documento = digitos(d.documento);
    if (d.whatsapp) {
      const n = digitos(d.whatsapp);
      if (n.length < 10 || n.length > 13) throw new Aviso("WhatsApp inválido. Informe com o DDD.");
      d.whatsapp = n.length <= 11 ? `55${n}` : n;
    }
    if (id) {
      conferir(await db.from("clientes").update(d).eq("id", id).select("id").single());
      return { ok: "Cliente atualizado.", ir: `/clientes/${id}` };
    }
    const novo = conferir(await db.from("clientes").insert(d).select("id").single())!;
    return { ok: "Cliente cadastrado. Agora inclua o contrato.", ir: `/contratos/novo?cliente=${novo.id}` };
  });
}
export async function situacaoCliente(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id, ativo } = ler(z.object({ id: c.id("cliente"), ativo: c.marcado }), form);
    conferir(await db.from("clientes").update({ ativo }).eq("id", id));
    return ativo ? "Cliente reativado." : "Cliente arquivado. O histórico continua disponível.";
  });
}
export async function unirClientes(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { fica, sai } = ler(z.object({ fica: c.id("cliente"), sai: c.id("cadastro duplicado") }), form);
    conferir(await db.rpc("unir_clientes", { p_fica: fica, p_sai: sai }));
    return "Cadastros unidos. Todo o histórico está aqui.";
  });
}
export async function salvarObservacoes(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id, observacoes } = ler(z.object({ id: c.id("cliente"), observacoes: c.textoOpcional }), form);
    conferir(await db.from("clientes").update({ observacoes }).eq("id", id));
    return "Observações salvas.";
  });
}

const pct = (nome: string) => c.percentual(nome);
const listaDistribuicao = z.string().transform((t) => JSON.parse(t)).pipe(z.array(z.object({ profissional_id: z.uuid().nullable(), caixinha_id: z.uuid().nullable(), percentual: pct("distribuição"), junto_salario: z.boolean() })))
  .transform((l) => l.filter((x) => x.percentual > 0));
const listaRepasses = z.string().transform((t) => JSON.parse(t)).pipe(z.array(z.object({ favorecido: c.texto("quem recebe o repasse"), tipo: z.enum(["percentual", "fixo"]), percentual: z.string(), valor: z.string(), apos_imposto: z.boolean(), abate_base: z.boolean(), gera_pagamento: z.boolean() })));

const contrato = z.object({
  id: c.idOpcional, cliente_id: c.id("cliente"), titulo: c.texto("nome do contrato"), processo: c.textoOpcional, area: c.opcao(AREAS, "área"), classificacao: c.opcao(CLASSIFICACOES, "classificação"), modalidade: c.opcao(MODALIDADES, "forma de cobrança"),
  valor_parcela: c.valorOpcional("valor"), valor_entrada: c.valorOpcional("entrada"), parcelas: z.preprocess((v) => (v ? v : null), z.coerce.number().int().min(1).max(240).nullable()), dia_vencimento: c.inteiro("dia do vencimento", 1, 31),
  inicio: c.data("início"), fim: c.dataOpcional, forma: c.opcao(FORMAS, "forma de pagamento"), emite_nota: c.marcado, status: z.enum(["ativo", "suspenso", "encerrado"]).default("ativo"), observacoes: c.textoOpcional,
  distribuicao: listaDistribuicao, repasses: listaRepasses,
});
export async function salvarContrato(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const d = ler(contrato, form);
    if (d.modalidade !== "avulso" && d.valor_parcela <= 0) throw new Aviso("Informe o valor da parcela.");
    if (d.modalidade === "parcelado" && !d.parcelas) throw new Aviso("Informe o número de parcelas.");
    if (d.fim && d.fim < d.inicio) throw new Aviso("O fim do contrato não pode ser antes do início.");
    if (d.modalidade !== "parcelado") { d.parcelas = null; d.valor_entrada = 0; }
    const quem = d.distribuicao.map((x) => x.profissional_id ?? x.caixinha_id);
    if (new Set(quem).size !== quem.length) throw new Aviso("A mesma pessoa aparece duas vezes na distribuição.");
    const repasses = d.repasses.map((r) => {
      const v = lerValor(r.tipo === "fixo" ? r.valor : r.percentual);
      if (!(v > 0) || (r.tipo === "percentual" && v > 100)) throw new Aviso(`Informe o repasse de ${r.favorecido}.`);
      return { ...r, percentual: r.tipo === "percentual" ? v / 100 : null, valor: r.tipo === "fixo" ? v : null };
    });
    conferir(await db.rpc("salvar_contrato", { p: { ...d, repasses } }));
    return { ok: "Contrato salvo.", ir: `/clientes/${d.cliente_id}` };
  });
}
export async function excluirContrato(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id, cliente } = ler(z.object({ id: c.id("contrato"), cliente: c.id("cliente") }), form);
    const { count } = await db.from("recebimentos").select("id", { count: "exact", head: true }).eq("contrato_id", id);
    if (count) throw new Aviso("Este contrato tem recebimentos. Encerre-o em vez de excluir, para manter o histórico.");
    conferir(await db.from("contratos").delete().eq("id", id));
    return { ok: "Contrato excluído.", ir: `/clientes/${cliente}` };
  });
}

// ------------------------------------------------------------ documentos
const TIPOS_ARQUIVO = ["application/pdf", "image/png", "image/jpeg", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/msword", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"];
export async function enviarDocumento(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const d = ler(z.object({ cliente_id: c.id("cliente"), contrato_id: c.idOpcional, tipo: c.opcao(TIPOS_DOCUMENTO, "tipo"), validade: c.dataOpcional }), form);
    const arquivo = form.get("arquivo");
    if (!(arquivo instanceof File) || !arquivo.size) throw new Aviso("Escolha um arquivo.");
    if (!TIPOS_ARQUIVO.includes(arquivo.type)) throw new Aviso("Envie PDF, imagem, Word ou Excel.");
    if (arquivo.size > 4 * 1024 * 1024) throw new Aviso("O arquivo passa de 4 MB. Reduza o PDF e tente de novo.");
    const extensao = arquivo.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "pdf";
    const caminho = `${d.cliente_id}/${crypto.randomUUID()}.${extensao}`;
    const { error } = await db.storage.from("documentos").upload(caminho, arquivo, { contentType: arquivo.type });
    if (error) { console.error(error); throw new Aviso("O arquivo não pôde ser enviado. Tente de novo."); }
    const r = await db.from("documentos").insert({ ...d, nome: arquivo.name.slice(0, 200), caminho, tamanho: arquivo.size });
    if (r.error) { await db.storage.from("documentos").remove([caminho]); conferir(r); }
    return "Documento anexado.";
  });
}
export async function excluirDocumento(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { id } = ler(z.object({ id: c.id("documento") }), form);
    const doc = conferir(await db.from("documentos").select("caminho").eq("id", id).single())!;
    conferir(await db.from("documentos").delete().eq("id", id));
    conferir(await db.from("notas").update({ arquivo: null }).eq("arquivo", doc.caminho));
    await db.storage.from("documentos").remove([doc.caminho]);
    return "Documento excluído.";
  });
}
