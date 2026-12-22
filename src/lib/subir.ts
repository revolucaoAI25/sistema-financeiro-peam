import "server-only";
import { Aviso, conferir, traduzErro } from "./acao";
import { caixinhas, configuracao, contas, equipe, parametrosDo, todas } from "./dados";
import { extratoOfx, decodificar, lerCsv, lerTabela, lerTextoBB, soNovas, textoPdf, type Extrato } from "./extrato";
import { conciliarCertas } from "./extrato-servidor";
import { digitos, documentoValido, mesAtual, nomeMes, semAcento, soma, somaMes } from "./formato";
import { lerNotaXml, type NotaLida } from "./nota-xml";
import { ehAplicacaoAutomatica } from "./ofx";
import { acharCliente, agrupar, gravarClientes, gravarDespesas, gravarReceitas, limparFatias, mesesReduzidos, separarNovas } from "./planilhas/carga";
import { abrirPlanilha, lerClientes, lerDespesas, lerReceita, norm, reconhecer, tabelaDe, type Gasto, type LinhaCliente, type LinhaReceita } from "./planilhas/ler";
import type { banco } from "./supabase/servidor";

type Db = Awaited<ReturnType<typeof banco>>;
export const LIMITE = 4 * 1024 * 1024;
type Lido =
  | { tipo: "extrato"; extrato: Extrato }
  | { tipo: "receita"; linhas: LinhaReceita[]; avisos: string[] }
  | { tipo: "despesas"; linhas: Gasto[]; avisos: string[] }
  | { tipo: "clientes"; linhas: LinhaCliente[]; avisos: string[] }
  | { tipo: "notas"; notas: NotaLida[] }
  | { tipo: "documento"; texto: string };

export type MesDaPlanilha = { mes: string; nome: string; total: number; linhas: number; novas: number; fechado: boolean; antigo: boolean };
export type NotaParaRegistrar = NotaLida & { indice: number; cliente_id: string | null; cliente: string | null; vinculo: string | null; ja: boolean };
export type Analise = { nome: string; avisos: string[] } & (
  | { tipo: "extrato"; formato: string; conta: string | null; conta_id: string | null; contas: { id: string; nome: string }[]; de: string; ate: string; total: number; novas: number; entradas: number; saidas: number }
  | { tipo: "receita"; meses: MesDaPlanilha[]; clientesNovos: string[] }
  | { tipo: "despesas"; meses: MesDaPlanilha[] }
  | { tipo: "clientes"; novos: string[]; existentes: number }
  | { tipo: "notas"; notas: NotaParaRegistrar[] }
  | { tipo: "documento"; cliente_id: string | null; documento: string; validade: string | null }
);

/** Descobre o que é o arquivo pelo conteúdo. A pessoa não precisa dizer o que está subindo. */
async function lerArquivo(arquivo: File): Promise<Lido> {
  if (!arquivo.size) throw new Aviso("O arquivo está vazio.");
  if (arquivo.size > LIMITE) throw new Aviso("O arquivo passa de 4 MB. Divida o período ou reduza o PDF.");
  const nome = arquivo.name.normalize("NFC"), ext = nome.split(".").pop()!.toLowerCase(), conteudo = await arquivo.arrayBuffer();
  if (ext === "ofx" || ext === "qfx") { const extrato = extratoOfx(conteudo); if (!extrato.linhas.length) throw new Aviso("O extrato não tem nenhum lançamento. Confira o período escolhido no banco."); return { tipo: "extrato", extrato }; }
  if (ext === "xml") { const notas = lerNotaXml(decodificar(conteudo)); if (!notas.length) throw new Aviso("Não achei nota fiscal de serviço neste XML."); return { tipo: "notas", notas }; }
  if (ext === "csv" || ext === "txt") {
    const texto = decodificar(conteudo);
    if (/<OFX>/i.test(texto)) return { tipo: "extrato", extrato: extratoOfx(texto) };
    return daTabela(lerCsv(texto), nome);
  }
  if (ext === "xlsx") {
    let w; try { w = await abrirPlanilha(conteudo); } catch { throw new Aviso("Não consegui abrir a planilha. Ela tem senha?"); }
    const avisos: string[] = [];
    switch (reconhecer(w)) {
      case "receita": {
        const linhas = lerReceita(w, nome, {}, avisos);
        limparFatias(linhas, new Set([...(await equipe()), ...(await caixinhas())].map((x) => x.sigla)), [], avisos);
        return { tipo: "receita", linhas, avisos };
      }
      case "despesas": { const linhas = lerDespesas(w, nome, avisos).filter((g) => g.data <= somaMes(mesAtual(), 1)); if (!linhas.length) throw new Aviso(avisos[0] ?? "Não achei despesas nesta planilha."); return { tipo: "despesas", linhas, avisos }; }
      case null: throw new Aviso("Não reconheci esta planilha. Dá para subir a planilha de receita, a de despesas, a lista de clientes ou o extrato.");
      default: return daTabela(tabelaDe(w.worksheets[0]), nome);
    }
  }
  if (ext === "xls") throw new Aviso("Este é o formato antigo do Excel. Abra o arquivo, use Salvar como, escolha .xlsx e suba de novo.");
  if (ext === "pdf") {
    let textos: string[]; try { textos = await textoPdf(conteudo); } catch { throw new Aviso("Não consegui abrir o PDF. Ele tem senha?"); }
    const extrato = lerTextoBB(textos);
    if (extrato.linhas.length && extrato.conta) return { tipo: "extrato", extrato };
    if (/extrato de conta/i.test(textos.slice(0, 12).join(" "))) throw new Aviso("Parece um extrato, mas não consegui ler os lançamentos. Baixe em OFX (Money) no site do banco.");
    return { tipo: "documento", texto: textos.join("\n") };
  }
  if (["png", "jpg", "jpeg", "docx", "doc"].includes(ext)) return { tipo: "documento", texto: "" };
  throw new Aviso("Este tipo de arquivo não é aceito. Use PDF, OFX, CSV, Excel, XML, Word ou imagem.");
}
function daTabela(tabela: unknown[][], nome: string): Lido {
  const extrato = lerTabela(tabela);
  if (extrato) return { tipo: "extrato", extrato };
  const avisos: string[] = [], linhas = lerClientes(tabela, nome, avisos);
  if (linhas.length) return { tipo: "clientes", linhas, avisos };
  throw new Aviso("Não reconheci as colunas. Para extrato: data, histórico e valor. Para clientes: nome e CPF/CNPJ, e-mail ou WhatsApp.");
}
const mesmaConta = (arquivo: string | null, cadastrada: string | null) => {
  const [a, b] = [digitos(arquivo).replace(/^0+/, ""), digitos(cadastrada).replace(/^0+/, "")];
  return !!a && !!b && (a === b || a.endsWith(b) || b.endsWith(a) || (b.length > 4 && a.endsWith(b.slice(0, -1)))); // alguns arquivos vêm sem o dígito
};
const clientesTodos = (db: Db) => todas<{ id: string; nome: string; documento: string | null }>((a, b) => db.from("clientes").select("id, nome, documento").order("nome").order("id").range(a, b));

/** Onde a nota se encaixa: parcela em aberto ou recebimento sem nota, do mesmo cliente e valor. */
async function encaixe(db: Db, cliente_id: string, n: NotaLida) {
  const t = conferir(await db.from("v_titulos").select("id, referencia, vencimento").eq("cliente_id", cliente_id).eq("valor", n.valor).is("nota_id", null).in("situacao", ["aberto", "parcial", "atrasado"]).order("vencimento").limit(1)) as { id: string; referencia: string }[];
  const r = conferir(await db.from("recebimentos").select("id, data, contrato_id").eq("cliente_id", cliente_id).eq("valor", n.valor).is("nota_id", null).eq("recibo", false).order("data", { ascending: false }).limit(1)) as { id: string; data: string }[];
  return { recebimento: r[0] ?? null, titulo: r[0] ? null : (t[0] ?? null) };
}
const TIPO_DOC: [string, RegExp][] = [["certidao", /certid[aã]o/i], ["nota", /nfs-?e|nota fiscal|danfse/i], ["boleto", /linha digit[aá]vel|boleto|ficha de compensa/i], ["comprovante", /comprovante/i], ["relatorio", /relat[oó]rio/i], ["proposta", /proposta de honor|proposta/i], ["contrato", /contrato/i]];

export async function analisarArquivo(db: Db, arquivo: File): Promise<Analise> {
  const lido = await lerArquivo(arquivo), nome = arquivo.name.normalize("NFC");
  if (lido.tipo === "extrato") {
    const bancarias = (await contas()).filter((c) => c.ativo && c.tipo !== "caixa"), { extrato: e } = lido;
    const conta = bancarias.find((c) => mesmaConta(e.conta, c.numero)) ?? null, datas = e.linhas.map((l) => l.data).sort();
    const uteis = e.linhas.filter((l) => !ehAplicacaoAutomatica(l.historico));
    const novas = conta ? soNovas(uteis, await guardadas(db, conta.id, datas[0], datas.at(-1)!)).length : uteis.length;
    return { tipo: "extrato", nome, avisos: [], formato: e.formato, conta: e.conta, conta_id: conta?.id ?? null, contas: bancarias.map(({ id, nome }) => ({ id, nome })), de: datas[0], ate: datas.at(-1)!, total: uteis.length, novas, entradas: soma(uteis.filter((l) => l.valor > 0), (l) => l.valor), saidas: soma(uteis.filter((l) => l.valor < 0), (l) => -l.valor) };
  }
  if (lido.tipo === "receita" || lido.tipo === "despesas") {
    const fechados = new Set((conferir(await db.from("fechamentos").select("competencia")) as { competencia: string }[]).map((f) => f.competencia));
    const meses = [...new Set(lido.linhas.map((l) => l.mes))].sort(), [de, ate] = [meses[0], meses.at(-1)!];
    const montar = (total: (m: string) => number, linhas: (m: string) => number, novas: (m: string) => number): MesDaPlanilha[] => meses.map((m) => ({ mes: m, nome: nomeMes(m), total: total(m), linhas: linhas(m), novas: novas(m), fechado: fechados.has(m), antigo: m < somaMes(mesAtual(), -1) }));
    if (lido.tipo === "receita") {
      const cs = await clientesTodos(db), ja = await todas<{ id: string; cliente_id: string; data: string; valor: number }>((a, b) => db.from("recebimentos").select("id, cliente_id, data, valor").gte("competencia", de).lte("competencia", ate).order("id").range(a, b));
      const grupos = agrupar(lido.linhas), novas = grupos.flatMap((g) => { const c = acharCliente(cs, g); return c ? separarNovas(g.linhas, ja.filter((x) => x.cliente_id === c.id)) : g.linhas; });
      return { tipo: "receita", nome, avisos: lido.avisos, clientesNovos: grupos.filter((g) => !acharCliente(cs, g)).map((g) => g.nome), meses: montar((m) => soma(lido.linhas.filter((l) => l.mes === m && l.conta), (l) => l.valor), (m) => lido.linhas.filter((l) => l.mes === m).length, (m) => novas.filter((l) => l.mes === m).length) };
    }
    const ja = await todas<{ descricao: string; valor: number; competencia: string }>((a, b) => db.from("despesas").select("id, descricao, valor, competencia").not("pago_em", "is", null).gte("competencia", de).lte("competencia", ate).order("id").range(a, b));
    const vagas = new Map<string, number>(), chave = (m: string, v: number, d: string) => `${m}|${v}|${norm(d)}`;
    ja.forEach((d) => { const k = chave(d.competencia, d.valor, d.descricao); vagas.set(k, (vagas.get(k) ?? 0) + 1); });
    const novas = lido.linhas.filter((g) => { const k = chave(g.mes, g.valor, g.descricao), n = vagas.get(k) ?? 0; if (n) vagas.set(k, n - 1); return !n; });
    return { tipo: "despesas", nome, avisos: lido.avisos, meses: montar((m) => soma(lido.linhas.filter((l) => l.mes === m), (l) => l.valor), (m) => lido.linhas.filter((l) => l.mes === m).length, (m) => novas.filter((l) => l.mes === m).length) };
  }
  const cs = await clientesTodos(db);
  if (lido.tipo === "clientes") { const novos = lido.linhas.filter((l) => !acharCliente(cs, { nome: l.nome, doc: l.documento })); return { tipo: "clientes", nome, avisos: lido.avisos, novos: novos.map((l) => l.nome), existentes: lido.linhas.length - novos.length }; }
  if (lido.tipo === "notas") {
    const proprio = digitos((await configuracao()).escritorio_cnpj);
    const notas = await Promise.all(lido.notas.map(async (n, indice): Promise<NotaParaRegistrar> => {
      const c = cs.find((x) => n.documento && digitos(x.documento) === n.documento) ?? (n.nome ? acharCliente(cs, { nome: n.nome, doc: null }) : undefined);
      const ja = conferir(await db.from("notas").select("id").eq("numero", n.numero).eq("cancelada", false).gte("emissao", `${n.emissao.slice(0, 4)}-01-01`).lte("emissao", `${n.emissao.slice(0, 4)}-12-31`).limit(1))!.length > 0;
      const v = c && !ja ? await encaixe(db, c.id, n) : null;
      return { ...n, indice, cliente_id: c?.id ?? null, cliente: c?.nome ?? null, ja, vinculo: v?.recebimento ? `Entra no recebimento de ${v.recebimento.data.split("-").reverse().join("/")}` : v?.titulo ? `Entra na parcela ${v.titulo.referencia}` : null };
    }));
    return { tipo: "notas", nome, avisos: proprio && lido.notas.some((n) => n.documento === proprio) ? ["Esta nota foi emitida para o escritório, não por ele."] : [], notas };
  }
  // Documento solto: procura no texto o CPF, o CNPJ ou o nome de um cliente.
  const alvo = `${nome}\n${lido.texto}`, docs = new Set((alvo.match(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}|\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/g) ?? []).map(digitos).filter(documentoValido));
  const texto = semAcento(alvo), porDoc = cs.filter((c) => docs.has(digitos(c.documento))), porNome = cs.filter((c) => c.nome.length > 8 && texto.includes(semAcento(c.nome)));
  const achado = porDoc.length === 1 ? porDoc[0] : porNome.sort((a, b) => b.nome.length - a.nome.length)[0];
  const v = lido.texto.match(/v[aá]lid[ao] at[eé]:?\s*(\d{2})\/(\d{2})\/(\d{4})/i) ?? lido.texto.match(/validade:?\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  const tipo = TIPO_DOC.find(([, r]) => r.test(nome))?.[0] ?? TIPO_DOC.find(([, r]) => r.test(lido.texto.slice(0, 3000)))?.[0] ?? "outro";
  return { tipo: "documento", nome, avisos: [], cliente_id: achado?.id ?? null, documento: tipo, validade: tipo === "certidao" && v ? `${v[3]}-${v[2]}-${v[1]}` : null };
}
const guardadas = (db: Db, conta: string, de: string, ate: string) => todas<{ data: string; valor: number; identificador: string }>((a, b) => db.from("extrato_linhas").select("data, valor, identificador").eq("conta_id", conta).gte("data", de).lte("data", ate).order("id").range(a, b));

export type Escolhas = { conta_id?: string | null; meses?: string[]; antigos?: string[]; notas?: { indice: number; cliente_id: string }[]; cliente_id?: string | null; documento?: string; validade?: string | null };
export type Gravado = { ok: string; avisos: string[]; ir?: { href: string; texto: string } };

export async function gravarArquivo(db: Db, arquivo: File, o: Escolhas): Promise<Gravado> {
  const lido = await lerArquivo(arquivo), s = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;
  if (lido.tipo === "extrato") {
    const conta = (await contas()).find((c) => c.id === o.conta_id);
    if (!conta) throw new Aviso("Escolha de que conta é este extrato.");
    if (lido.extrato.conta && conta.numero && !mesmaConta(lido.extrato.conta, conta.numero)) throw new Aviso(`Este extrato é da conta ${lido.extrato.conta}, e você escolheu ${conta.nome} (${conta.numero}).`);
    const datas = lido.extrato.linhas.map((l) => l.data).sort(), [de, ate] = [datas[0], datas.at(-1)!];
    const novas = soNovas(lido.extrato.linhas, await guardadas(db, conta.id, de, ate)).map((l) => ({ ...l, conta_id: conta.id, ignorado: ehAplicacaoAutomatica(l.historico), motivo: ehAplicacaoAutomatica(l.historico) ? "Aplicação automática" : null }));
    for (let i = 0; i < novas.length; i += 500) conferir(await db.from("extrato_linhas").upsert(novas.slice(i, i + 500), { onConflict: "conta_id,identificador", ignoreDuplicates: true }));
    // O arquivo original vai no pacote da contabilidade.
    const ext = arquivo.name.split(".").pop()!.toLowerCase().replace(/[^a-z]/g, "");
    if (novas.length) { const { error } = await db.storage.from("documentos").upload(`extratos/${conta.id}/${de}_${ate}_${Date.now()}.${ext}`, await arquivo.arrayBuffer(), { contentType: "application/octet-stream" }); if (error) console.error("não guardou o extrato", error.message); }
    const { feitas, pendentes } = await conciliarCertas(db, conta), uteis = novas.filter((l) => !l.ignorado).length;
    return { ok: `${s(uteis, "linha nova", "linhas novas")} do banco. ${feitas ? `${s(feitas, "já estava lançada e foi conciliada", "já estavam lançadas e foram conciliadas")}. ` : ""}${pendentes ? `${s(pendentes, "linha espera", "linhas esperam")} sua confirmação.` : "Nada a conferir."}`, avisos: [], ir: pendentes ? { href: `/conciliacao?conta=${conta.id}`, texto: `Conferir ${s(pendentes, "linha", "linhas")}` } : undefined };
  }
  const avisos = "avisos" in lido ? lido.avisos : [];
  if (lido.tipo === "receita" || lido.tipo === "despesas") {
    const lista = (await contas()).filter((c) => c.ativo), conta = lista.find((c) => c.tipo === "corrente"), caixa = lista.find((c) => c.tipo === "caixa") ?? conta;
    if (!conta || !caixa) throw new Aviso("Cadastre primeiro a conta do banco, em Configurações.");
    const escolhidos = new Set(o.meses ?? []);
    if (!escolhidos.size) throw new Aviso("Marque pelo menos um mês.");
    if (lido.tipo === "receita") {
      const linhas = lido.linhas.filter((l) => escolhidos.has(l.mes)), ultimo = linhas.map((l) => l.mes).sort().at(-1)!;
      const r = await gravarReceitas(db, agrupar(linhas), { reduzido: mesesReduzidos(linhas), ultimo, conta: conta.id, caixa: caixa.id, avisos, historico: (m) => !!o.antigos?.includes(m), imposto: (await parametrosDo(ultimo)).imposto });
      return { ok: `${s(r.recebimentos, "recebimento lançado", "recebimentos lançados")}.${r.repetidos ? ` ${s(r.repetidos, "já estava", "já estavam")} no sistema.` : ""}${r.novosClientes ? ` ${s(r.novosClientes, "cliente novo", "clientes novos")}, com contrato para conferir.` : ""}`, avisos, ir: { href: `/receita?mes=${ultimo.slice(0, 7)}`, texto: "Ver a receita" } };
    }
    const linhas = lido.linhas.filter((l) => escolhidos.has(l.mes)), r = await gravarDespesas(db, linhas, conta.id, avisos);
    return { ok: `${s(r.criadas, "despesa lançada", "despesas lançadas")}.${r.baixadas ? ` ${s(r.baixadas, "conta em aberto foi paga", "contas em aberto foram pagas")}.` : ""}${r.repetidas ? ` ${s(r.repetidas, "já estava", "já estavam")} no sistema.` : ""}`, avisos, ir: { href: `/pagar?aba=mes&mes=${linhas.at(-1)!.mes.slice(0, 7)}`, texto: "Ver as despesas" } };
  }
  if (lido.tipo === "clientes") { const r = await gravarClientes(db, lido.linhas, avisos); return { ok: `${s(r.criados, "cliente criado", "clientes criados")}, ${s(r.atualizados, "atualizado", "atualizados")}, ${r.iguais} sem mudança.`, avisos, ir: { href: "/clientes", texto: "Ver clientes" } }; }
  if (lido.tipo === "notas") {
    let feitas = 0;
    for (const { indice, cliente_id } of o.notas ?? []) {
      const n = lido.notas[indice]; if (!n) continue;
      const { recebimento, titulo } = await encaixe(db, cliente_id, n);
      const r = await db.from("notas").insert({ cliente_id, numero: n.numero, emissao: n.emissao, valor: n.valor, referencia: n.referencia }).select("id").single();
      if (r.error) { avisos.push(`Nota ${n.numero}: ${traduzErro(r.error)}`); continue; }
      if (recebimento) conferir(await db.from("recebimentos").update({ nota_id: r.data.id }).eq("id", recebimento.id));
      else if (titulo) conferir(await db.from("titulos").update({ nota_id: r.data.id }).eq("id", titulo.id));
      feitas++;
    }
    if (!feitas) throw new Aviso(avisos[0] ?? "Escolha o cliente da nota.");
    return { ok: `${s(feitas, "nota registrada", "notas registradas")}.`, avisos, ir: { href: "/notas?aba=enviar", texto: "Ver notas" } };
  }
  if (!o.cliente_id) throw new Aviso("Escolha de que cliente é este documento.");
  const ext = arquivo.name.split(".").pop()!.toLowerCase().replace(/[^a-z0-9]/g, ""), caminho = `${o.cliente_id}/${crypto.randomUUID()}.${ext}`;
  const { error } = await db.storage.from("documentos").upload(caminho, arquivo, { contentType: arquivo.type || "application/octet-stream" });
  if (error) throw new Aviso("O arquivo não pôde ser guardado. Tente de novo.");
  const r = await db.from("documentos").insert({ cliente_id: o.cliente_id, tipo: o.documento ?? "outro", validade: o.validade || null, nome: arquivo.name.slice(0, 200), caminho, tamanho: arquivo.size });
  if (r.error) { await db.storage.from("documentos").remove([caminho]); throw new Aviso(traduzErro(r.error)); }
  return { ok: "Documento guardado na ficha do cliente.", avisos: [], ir: { href: `/clientes/${o.cliente_id}?aba=documentos`, texto: "Ver documentos" } };
}
