"use server";

import { Aviso, c, conferir, executar, ler, z, type Resultado } from "@/lib/acao";
import { todas } from "@/lib/dados";
import { digitos, reais, somaDias } from "@/lib/formato";
import { sugerir, type LinhaBanco } from "@/lib/conciliacao";
import { ehAplicacaoAutomatica, lerOfx } from "@/lib/ofx";
import type { banco } from "@/lib/supabase/servidor";
import type { Movimento } from "@/lib/tipos";

type Db = Awaited<ReturnType<typeof banco>>;

/** Linhas do banco sem par e lançamentos ainda livres da mesma conta. */
async function pendentes(db: Db, conta: string) {
  const linhas = await todas<LinhaBanco & { movimentos: { id: string }[] }>((a, b) => db.from("extrato_linhas").select("id, data, valor, historico, movimentos(id)").eq("conta_id", conta).eq("ignorado", false).order("data").order("id").range(a, b));
  const livres = linhas.filter((l) => !l.movimentos.length);
  if (!livres.length) return { livres, movimentos: [] as Movimento[] };
  const movimentos = await todas<Movimento>((a, b) => db.from("movimentos").select("*").eq("conta_id", conta).is("extrato_linha_id", null).gte("data", somaDias(livres[0].data, -10)).order("data").order("id").range(a, b));
  return { livres, movimentos };
}

async function conciliarCertas(db: Db, conta: string) {
  const { livres, movimentos } = await pendentes(db, conta);
  let feitas = 0;
  for (const [linha, s] of sugerir(livres, movimentos)) {
    if (s.confianca !== "certa") continue;
    conferir(await db.rpc("conciliar", { p_linha: linha, p_movimentos: s.movimentos }));
    feitas++;
  }
  return feitas;
}

export async function importarExtrato(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const { conta_id } = ler(z.object({ conta_id: c.id("conta") }), form);
    const arquivo = form.get("arquivo");
    if (!(arquivo instanceof File) || !arquivo.size) throw new Aviso("Escolha o arquivo OFX baixado do banco.");
    let ofx;
    try { ofx = lerOfx(await arquivo.arrayBuffer()); } catch (e) { throw new Aviso(e instanceof Error ? e.message : "Arquivo inválido."); }
    if (!ofx.linhas.length) throw new Aviso("O arquivo não tem nenhum lançamento. Confira o período escolhido no banco.");
    const conta = conferir(await db.from("contas").select("nome, numero").eq("id", conta_id).single())!;
    const [noArquivo, cadastrada] = [digitos(ofx.conta), digitos(conta.numero)];
    if (noArquivo && cadastrada && !noArquivo.includes(cadastrada.replace(/^0+/, "")) && !cadastrada.includes(noArquivo.replace(/^0+/, "")) && !noArquivo.includes(cadastrada.replace(/^0+/, "").slice(0, -1)))
      throw new Aviso(`Este extrato é da conta ${ofx.conta}, e você escolheu ${conta.nome} (${conta.numero}).`);
    const linhas = ofx.linhas.map((l) => ({ ...l, conta_id, ...(ehAplicacaoAutomatica(l.historico) ? { ignorado: true, motivo: "Aplicação automática" } : {}) }));
    const novas = conferir(await db.from("extrato_linhas").upsert(linhas, { onConflict: "conta_id,identificador", ignoreDuplicates: true }).select("id"))?.length ?? 0;
    // O OFX original fica guardado para ir no pacote da contabilidade.
    const datas = linhas.map((l) => l.data).sort();
    const { error } = await db.storage.from("documentos").upload(`extratos/${conta_id}/${datas[0]}_${datas.at(-1)}_${Date.now()}.ofx`, await arquivo.arrayBuffer(), { contentType: "application/octet-stream" });
    if (error) console.error("não guardou o OFX", error.message);
    const feitas = await conciliarCertas(db, conta_id);
    return { ok: `${novas} linhas novas${novas < linhas.length ? ` (${linhas.length - novas} já estavam aqui)` : ""}. ${feitas} conciliadas sozinhas.`, ir: `/conciliacao?conta=${conta_id}` };
  });
}
export async function conciliarAutomatico(_: Resultado, form: FormData) {
  return executar("lancar", async (db) => {
    const n = await conciliarCertas(db, ler(z.object({ conta_id: c.id("conta") }), form).conta_id);
    return n ? `${n} linhas conciliadas.` : "Nenhum par certo encontrado. Confira as sugestões uma a uma.";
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
