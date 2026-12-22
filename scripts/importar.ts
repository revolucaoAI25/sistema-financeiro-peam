/**
 * Carga inicial a partir das planilhas do escritório.
 *
 *   npm run importar -- <pasta> [--simular] [--desde AAAA-MM]
 *
 * A pasta fica FORA do repositório e contém:
 *   base.json                          equipe, cotas, contas e despesas fixas (modelo em docs/base.exemplo.json)
 *   PLANILHA RECEITA - <MÊS> <ANO>.xlsx  uma por mês
 *   DESPESAS ... - <ANO>.xlsx            uma por ano (opcional)
 *
 * --simular  lê tudo e mostra o resumo, sem gravar nada
 * --desde    meses a partir deste entram como lançamentos normais (contam para o fator e o fechamento);
 *            os anteriores entram como histórico, com o percentual que está na planilha
 *
 * Pode rodar de novo: cadastros existentes e meses já importados são pulados.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import ExcelJS from "exceljs";
import { z } from "zod";
import { valorRepasse } from "../src/lib/calculo";
import { centavos, digitos, documentoValido, fimDoMes, lerValor, MESES, reais, semAcento, somaMes } from "../src/lib/formato";
import { lerDistribuicao, type FatiaTexto } from "../src/lib/planilhas/distribuicao";

const n = z.number().default(0);
const Base = z.strictObject({
  escritorio: z.strictObject({ escritorio_nome: z.string(), escritorio_cnpj: z.string().optional(), parceiro_nome: z.string().optional(), chave_pix: z.string().optional(), dia_pagamento: z.number().optional() }).optional(),
  profissionais: z.array(z.strictObject({ sigla: z.string(), nome: z.string(), tipo: z.enum(["socio", "advogado", "funcionario", "estagiario"]).default("advogado"), recebe_comissao: z.boolean().default(true), aplica_reserva: z.boolean().default(true), aplica_fator: z.boolean().default(true), salario: n, inss: n, tarifa: n, salario_no_fechamento: z.boolean().default(true), percentual_parceiro: n, grupo_pagamento: z.string().optional(), parcelas_pagamento: z.number().default(1), ativo: z.boolean().default(true), ordem: z.number().default(100) })),
  caixinhas: z.array(z.strictObject({ sigla: z.string(), cotas: z.array(z.strictObject({ desde: z.string(), partes: z.record(z.string(), z.number()) })) })).default([]),
  contas: z.array(z.strictObject({ nome: z.string(), tipo: z.enum(["corrente", "custas", "caixa"]), banco: z.string().optional(), agencia: z.string().optional(), numero: z.string().optional(), saldo_inicial: n, data_saldo: z.string(), ordem: z.number().default(1) })).min(1),
  recorrentes: z.array(z.strictObject({ descricao: z.string(), fornecedor: z.string().optional(), categoria: z.string(), valor: z.number(), valor_parceiro: n, dia_vencimento: z.number(), forma: z.string().default("boleto"), valor_variavel: z.boolean().default(false), inicio: z.string(), fim: z.string().optional() })).default([]),
  /** Regras por cliente que não estão nas colunas da planilha. "cliente" é um trecho do nome. */
  repasses: z.array(z.strictObject({ cliente: z.string(), favorecido: z.string(), tipo: z.enum(["percentual", "fixo"]), percentual: z.number().optional(), valor: z.number().optional(), apos_imposto: z.boolean().default(true), abate_base: z.boolean().default(true), desde: z.string().default("2000-01"), ate: z.string().default("2999-12") })).default([]),
  junto_salario: z.array(z.strictObject({ cliente: z.string(), sigla: z.string() })).default([]),
  /** Outras formas de escrever a sigla na planilha: {"FULANO": "FU"}. */
  apelidos: z.record(z.string(), z.string()).default({}),
  /** Siglas que aparecem na planilha mas não recebem (parte do próprio escritório). */
  siglas_ignoradas: z.array(z.string()).default(["ESC"]),
});

type Linha = { mes: string; area: string; cliente: string; obs: string | null; doc: string | null; classificacao: string; data: string; valor: number; forma: string; nota: string | null; recibo: boolean; conta: boolean; fatias: FatiaTexto[]; origem: string };
type Gasto = { mes: string; grupo: string; data: string; descricao: string; valor: number };

const args = process.argv.slice(2);
const pasta = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--desde");
const simular = args.includes("--simular");
const desdeTexto = args.includes("--desde") ? args[args.indexOf("--desde") + 1] : null;
if (!pasta || !fs.existsSync(path.join(pasta, "base.json")) || (desdeTexto !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(desdeTexto ?? ""))) { console.error("Uso: npm run importar -- <pasta com base.json e planilhas> [--simular] [--desde AAAA-MM]"); process.exit(1); }
const desde = desdeTexto ? `${desdeTexto}-01` : "9999-01-01";
const avisos: string[] = [];

const norm = (t: string) => semAcento(t).toUpperCase().replace(/\s+/g, " ").trim();
const valorDe = (c: ExcelJS.CellValue): unknown => (c && typeof c === "object" && !(c instanceof Date) ? ("result" in c ? valorDe(c.result as ExcelJS.CellValue) : "richText" in c ? c.richText.map((t) => t.text).join("") : "text" in c ? c.text : null) : c);
const texto = (v: unknown) => (v == null ? "" : String(v).trim());
const numero = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" && v.trim() ? lerValor(v) : NaN);
const dataDe = (v: unknown) => (v instanceof Date && v.getUTCFullYear() > 2000 ? v.toISOString().slice(0, 10) : null);
const mesNoNome = (t: string) => { const i = MESES.findIndex((m) => norm(t).startsWith(norm(m)) || new RegExp(`(^|[^A-Z])${norm(m)}`).test(norm(t))); return i < 0 ? null : String(i + 1).padStart(2, "0"); };

/** Nome todo em maiúsculas vira "Fulano de Tal"; quem já está escrito normalmente não muda. */
const SIGLAS_NOME = /^(LTDA|S\/?A|ME|EPP|EIRELI|MG|SP|RJ|II|III|IV)$/;
const nomeProprio = (t: string) => (t !== t.toUpperCase() ? t : t.toLowerCase().split(" ").map((p, i) => (SIGLAS_NOME.test(p.replace(/[.,]/g, "").toUpperCase()) ? (/^ltda/.test(p) ? "Ltda" + p.slice(4) : p.toUpperCase()) : i > 0 && /^(d[aeo]s?|e|em)$/.test(p) ? p : p.replace(/(^|[-(/.'])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()))).join(" "));
function areaDe(t: string) {
  const x = norm(t);
  if (/DILIGENCIA|CONSULTA/.test(x)) return "consultas";
  if (x.includes("PARCERIA")) return "parcerias";
  if (x.includes("ELEITORAL")) return "eleitoral";
  if (x.includes("PUBLICO")) return "publico";
  return "privado";
}
const classeDe = (t: string, area: string) => { const x = norm(t); return x.startsWith("EXIT") ? "exito" : x.startsWith("SUCUMB") ? "sucumbencia" : x.startsWith("CONSULT") || (area === "consultas" && !x) ? "consulta" : x.startsWith("INDICA") ? "indicacao" : "honorarios"; };
const formaDe = (t: string) => { const x = norm(t); return x.startsWith("BOLE") ? "boleto" : x.startsWith("PIX") ? "pix" : /^DEP.*JUD/.test(x) || x.startsWith("ACORDO JUD") ? "deposito_judicial" : x.startsWith("DEP") ? "deposito" : x.startsWith("TED") ? "ted" : x.startsWith("DINHEIRO") ? "dinheiro" : x.startsWith("CART") ? "cartao" : "outro"; };

/** "50% FULANO - ESC.10%" vira "FU 50% - ESC 10%". */
const arrumar = (t: string, apelidos: Record<string, string>) => {
  let x = norm(t).replace(/([A-Z])\.(?=\s*\d)/g, "$1 ");
  for (const [de, para] of Object.entries(apelidos)) x = x.replaceAll(norm(de), para);
  return /^\d+([.,]\d+)?\s*%?\s*[A-Z]/.test(x) ? x.replace(/(\d+(?:[.,]\d+)?)\s*%?\s*([A-Z]+)/g, "$2 $1%") : x;
};
async function lerReceita(arquivo: string, apelidos: Record<string, string>): Promise<Linha[]> {
  const nome = path.basename(arquivo).normalize("NFC");
  const ano = nome.match(/20\d\d/)?.[0], m = mesNoNome(nome.replace(/.*RECEITA/i, " "));
  if (!ano || !m) { avisos.push(`Arquivo ignorado, sem mês e ano no nome: ${nome}`); return []; }
  const mes = `${ano}-${m}-01`, w = new ExcelJS.Workbook(), saida: Linha[] = [];
  await w.xlsx.readFile(arquivo);
  let area: string | null = null, col: Record<string, number> = {};
  w.worksheets[0].eachRow((row, i) => {
    const v = Array.from({ length: 17 }, (_, k) => { const c = row.getCell(k + 1); return c.isMerged && c.master.address !== c.address ? null : valorDe(c.value); });
    const cab = v.find((x) => typeof x === "string" && /ADVOGADOS ASSOCIADOS\s*-/i.test(x)) as string | undefined;
    if (cab) { area = areaDe(cab.split("-").slice(1).join("-")); return; }
    const t = v.map((x) => norm(texto(x)));
    if (t.includes("CLIENTE")) { const acha = (r: RegExp) => t.findIndex((x) => r.test(x)); col = { cliente: t.indexOf("CLIENTE"), doc: acha(/CPF/), classe: acha(/CLASSIF/), data: acha(/^DATA/), valor: acha(/^VALOR/), forma: acha(/^FORMA/), nota: acha(/NOTA/) }; return; }
    if (!area || col.cliente === undefined) return;
    const cliente = texto(v[col.cliente]).replace(/\s+/g, " "), valor = numero(v[col.valor]);
    if (!cliente || /^(SUB)?TOTAL|PLANILHA|RECEITA TOTAL/i.test(cliente) || !(valor > 0)) return;
    const origem = `${nome}, linha ${i}`;
    let data = dataDe(v[col.data]);
    if (!data) { data = fimDoMes(mes); avisos.push(`${origem}: ${cliente} sem data válida, usei ${data}.`); }
    const { fatias, sobra } = lerDistribuicao(v.slice(1, col.cliente).map((x) => arrumar(texto(x), apelidos)).filter(Boolean), area);
    if (sobra.some((s) => /[A-Za-z0-9]/.test(s))) avisos.push(`${origem}: texto não reconhecido na distribuição de ${cliente}: ${sobra.join(" ")}`);
    const nota = texto(col.nota >= 0 ? v[col.nota] : null), par = cliente.match(/^(.*?)\s*\((.*)\)\s*$/);
    saida.push({ mes, area, cliente: nomeProprio(par?.[1] || cliente), obs: par?.[2] ?? null, doc: texto(v[col.doc]) || null, classificacao: classeDe(texto(v[col.classe]), area), data, valor: centavos(valor), forma: formaDe(texto(v[col.forma])), nota: /^\d+$/.test(nota) ? nota : null, recibo: /recibo/i.test(nota), conta: !/n[aã]o contabilizar/i.test(nota), fatias, origem });
  });
  return saida;
}

const SECOES: [RegExp, string][] = [[/^1\s*-/, "eventuais"], [/^2\s*-/, "salarios"], [/^3\s*-/, "distribuicao"], [/^4\s*-/, "encargos"], [/^5\s*-/, "prestadores"], [/^6\s*-/, "manutencao"], [/^7\s*-/, "caixa_interno"]];
async function lerDespesas(arquivo: string): Promise<Gasto[]> {
  const nome = path.basename(arquivo).normalize("NFC"), ano = nome.match(/20\d\d/)?.[0], w = new ExcelJS.Workbook(), saida: Gasto[] = [];
  if (!ano) return [];
  await w.xlsx.readFile(arquivo);
  for (const f of w.worksheets) {
    const i = MESES.findIndex((x) => norm(f.name).startsWith(norm(x).slice(0, 3))), m = i < 0 ? null : String(i + 1).padStart(2, "0");
    if (!m) continue;
    const mes = `${ano}-${m}-01`;
    let grupo: string | null = null;
    f.eachRow((row) => {
      const [a, b, c] = [1, 2, 3].map((k) => valorDe(row.getCell(k).value));
      const ta = texto(a), secao = SECOES.find(([r]) => r.test(ta));
      if (secao) { grupo = secao[1]; return; }
      const d = texto(b).replace(/\s+/g, " "), v = numero(c);
      if (/DESPESAS ATINENTES/i.test(d)) grupo = null;
      if (!grupo || !d || !(v > 0) || /^(SUB)?\s*TOTAL|^Descri/i.test(d)) return;
      const data = dataDe(a);
      saida.push({ mes, grupo, data: data && data.slice(0, 7) === mes.slice(0, 7) ? data : fimDoMes(mes), descricao: d, valor: centavos(v) });
    });
  }
  return saida;
}

const CATEGORIAS: [RegExp, string][] = [
  [/PRO.?LABORE DOS ADV/, "Salário de advogado"], [/PRO.?LABORE/, "Pró-labore"], [/13.? ?SAL|13O|DECIMO/, "13º salário"], [/FERIAS/, "Férias"], [/ESTAGI/, "Bolsa estágio"], [/SALARIO DOS FUNC|FUNCIONARI/, "Salário de funcionário"],
  [/FGTS/, "FGTS"], [/GPS|INSS/, "INSS / GPS"], [/SIMPLES|\bDAS\b/, "Simples Nacional (DAS)"], [/IPTU/, "IPTU"], [/DIARIA|FAXIN|LIMPEZA/, "Limpeza"], [/EMIVE|ALARME/, "Segurança e alarme"], [/CONTABIL/, "Contabilidade"], [/AR CONDIC/, "Manutenção de ar-condicionado"], [/IMPRESS/, "Locação de impressora"], [/MEDICINA/, "Medicina do trabalho"], [/TECNOLOG|INFORMAT/, "Informática e TI"], [/SISTEMA|ASSINATURA/, "Sistemas e assinaturas"],
  [/VALE TRANSP|TRANSFACIL/, "Vale transporte"], [/VALE REF|ALIMENTA/, "Vale refeição"], [/UNIMED|SAUDE/, "Plano de saúde"], [/CLARO|\bOI\b|\bNIO\b|TELEF|INTERNET|BANDA LARGA/, "Telefone e internet"], [/COND\.? |CONDOMINIO/, "Condomínio"], [/CEMIG|ENERGIA|SMARTBEN|\bLUZ\b/, "Energia elétrica"], [/GESTAO DE DOC/, "Guarda de documentos"],
  [/CARTAO/, "Cartão de crédito - tarifas"], [/MOTOBOY|CORREIO|SEDEX/, "Motoboy e entregas"], [/GRAFICA|PAPELARIA|KALUNGA/, "Gráfica e papelaria"], [/COMPRA/, "Compras do mês"], [/CONFRATERN/, "Eventos e confraternização"],
];
const RESERVA: Record<string, string> = { eventuais: "Outras eventuais", salarios: "Salário de funcionário", distribuicao: "Comissões", encargos: "Outros impostos", prestadores: "Outros prestadores", manutencao: "Outras de manutenção", caixa_interno: "Caixa interno" };

async function principal() {
  const lida = Base.safeParse(JSON.parse(fs.readFileSync(path.join(pasta!, "base.json"), "utf8")));
  if (!lida.success) throw new Error(`base.json: ${z.prettifyError(lida.error)}`);
  const base = lida.data;
  const arquivos = fs.readdirSync(pasta!).filter((a) => /\.xlsx$/i.test(a) && !a.startsWith("~$")).map((a) => path.join(pasta!, a));
  if (fs.readdirSync(pasta!).some((a) => /\.xls$/i.test(a))) avisos.push("Há arquivos .xls na pasta. Salve como .xlsx para que sejam lidos.");
  const ehReceita = (a: string) => /PLANILHA.*RECEITA(?!.*DESPESA)/i.test(path.basename(a).normalize("NFC"));
  const receitas = (await Promise.all(arquivos.filter(ehReceita).map((a) => lerReceita(a, base.apelidos)))).flat().sort((a, b) => a.mes.localeCompare(b.mes));
  const gastos = (await Promise.all(arquivos.filter((a) => /^DESPESAS/i.test(path.basename(a)) && !/^DESPESAS\s*-/i.test(path.basename(a))).map(lerDespesas))).flat();

  const siglas = new Set([...base.profissionais.map((p) => p.sigla), ...base.caixinhas.map((c) => c.sigla)]);
  const estranhas = new Map<string, number>();
  for (const r of receitas) {
    r.fatias.filter((f) => !siglas.has(f.sigla) && !base.siglas_ignoradas.includes(f.sigla)).forEach((f) => estranhas.set(f.sigla, (estranhas.get(f.sigla) ?? 0) + 1));
    r.fatias = r.fatias.filter((f) => siglas.has(f.sigla));
    if (r.fatias.reduce((t, f) => t + f.percentual, 0) > 1) { avisos.push(`${r.origem}: distribuição de ${r.cliente} passa de 100%. Importei sem distribuição.`); r.fatias = []; }
  }
  estranhas.forEach((q, s) => avisos.push(`Sigla ${s} aparece ${q} vezes e não está em base.json. Ficou de fora.`));

  // Mesmo CPF/CNPJ = mesmo cliente; sem documento válido, vale o nome.
  const clientes = new Map<string, { nome: string; doc: string | null; linhas: Linha[] }>(), porNome = new Map<string, string>();
  for (const r of receitas) {
    const doc = r.doc && documentoValido(r.doc) ? digitos(r.doc) : null, nome = norm(r.cliente);
    const chave = doc ?? porNome.get(nome) ?? nome;
    if (doc && !porNome.has(nome)) porNome.set(nome, doc);
    const c = clientes.get(chave) ?? { nome: r.cliente, doc, linhas: [] };
    c.nome = r.cliente; c.linhas.push(r); clientes.set(chave, c);
  }
  // nomes que apareceram sem documento antes de aparecer com ele
  for (const [k, c] of clientes) { const doc = porNome.get(k); if (doc && doc !== k && clientes.has(doc)) { const d = clientes.get(doc)!; d.linhas = [...c.linhas, ...d.linhas].sort((a, b) => a.mes.localeCompare(b.mes)); clientes.delete(k); } }

  // Mês em que os percentuais foram reduzidos: a maioria não é múltiplo de 0,5%.
  const meses = [...new Set(receitas.map((r) => r.mes))], ultimo = meses.at(-1) ?? "2000-01-01";
  const reduzido = new Set(meses.filter((m) => { const p = receitas.filter((r) => r.mes === m).flatMap((r) => r.fatias.map((f) => f.percentual * 200)); return p.length > 0 && p.filter((x) => Math.abs(x - Math.round(x)) < 1e-6).length / p.length < 0.7; }));
  console.log(`Receita: ${receitas.length} lançamentos em ${meses.length} meses, ${reais(receitas.filter((r) => r.conta).reduce((t, r) => t + r.valor, 0))}. ${clientes.size} clientes.`);
  console.log(`Meses com percentual já reduzido pelo fator: ${[...reduzido].map((m) => m.slice(0, 7)).join(", ") || "nenhum"}.`);
  console.log(`Despesas: ${gastos.length} lançamentos.`);

  if (!simular) await gravar(base, clientes, gastos, reduzido, ultimo);
  if (avisos.length) console.log(`\nPara conferir (${avisos.length}):\n- ${avisos.join("\n- ")}`);
  if (simular) console.log("\nSimulação: nada foi gravado.");
}

async function gravar(base: z.infer<typeof Base>, clientes: Map<string, { nome: string; doc: string | null; linhas: Linha[] }>, gastos: Gasto[], reduzido: Set<string>, ultimo: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, chave = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) throw new Error("Preencha NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY em .env.local");
  const db = createClient(url, chave, { auth: { persistSession: false } });
  const certo = <T,>(r: { data: T; error: { message: string } | null }, onde: string) => { if (r.error) throw new Error(`${onde}: ${r.error.message}`); return r.data; };
  const tudo = async <T,>(tabela: string, campos: string) => { const s: T[] = []; for (let i = 0; ; i += 1000) { const p = certo(await db.from(tabela).select(campos).order("id").range(i, i + 999), tabela) as T[]; s.push(...p); if (p.length < 1000) return s; } };
  type Id = { id: string; nome: string; sigla: string };

  if (base.escritorio) certo(await db.from("configuracoes").update(base.escritorio).eq("id", 1), "configurações");
  if (base.profissionais.length) certo(await db.from("profissionais").upsert(base.profissionais, { onConflict: "sigla", ignoreDuplicates: true }), "equipe");
  const prof = new Map((await tudo<Id>("profissionais", "id, sigla, nome")).map((p) => [p.sigla, p.id])), cx = new Map((await tudo<Id>("caixinhas", "id, sigla, nome")).map((c) => [c.sigla, c.id]));
  const cotas = base.caixinhas.flatMap((c) => c.cotas.flatMap((k) => Object.entries(k.partes).map(([s, percentual]) => { if (!cx.has(c.sigla) || !prof.has(s)) throw new Error(`Cota de ${c.sigla}: sigla ${s} desconhecida.`); return { caixinha_id: cx.get(c.sigla), profissional_id: prof.get(s), percentual, vigencia: `${k.desde}-01` }; })));
  if (cotas.length) certo(await db.from("caixinha_cotas").upsert(cotas, { onConflict: "caixinha_id,profissional_id,vigencia", ignoreDuplicates: true }), "cotas");
  let contas = await tudo<Id & { tipo: string }>("contas", "id, nome, tipo");
  const novasContas = base.contas.filter((c) => !contas.some((x) => x.nome === c.nome));
  if (novasContas.length) { certo(await db.from("contas").insert(novasContas), "contas"); contas = await tudo("contas", "id, nome, tipo"); }
  const conta = contas.find((c) => c.nome === base.contas.find((x) => x.tipo === "corrente")?.nome) ?? contas[0], caixa = contas.find((c) => c.tipo === "caixa") ?? conta;
  const cat = new Map((await tudo<Id & { grupo: string }>("categorias", "id, nome, grupo")).map((c) => [c.nome, c]));
  const fixas = await tudo<{ descricao: string }>("recorrentes", "id, descricao");
  const novas = base.recorrentes.filter((r) => !fixas.some((f) => f.descricao === r.descricao)).map(({ categoria, ...r }) => { if (!cat.has(categoria)) throw new Error(`Despesa fixa "${r.descricao}": categoria "${categoria}" não existe.`); return { ...r, categoria_id: cat.get(categoria)!.id }; });
  if (novas.length) certo(await db.from("recorrentes").insert(novas), "despesas fixas");

  const existentes = await tudo<{ id: string; nome: string; documento: string | null }>("clientes", "id, nome, documento");
  const jaTem = new Set((await tudo<{ competencia: string }>("recebimentos", "id, competencia")).map((r) => r.competencia));
  const regra = <T extends { cliente: string }>(l: T[], nome: string) => l.filter((r) => norm(nome).includes(norm(r.cliente)));
  let nc = 0, nk = 0, nr = 0;
  const lancar: { data: string; p: object; origem: string }[] = [];

  for (const c of clientes.values()) {
    const publico = /^(PREF|MUNICIPIO|CAMARA MUN)/.test(norm(c.nome)), fim = c.linhas.at(-1)!;
    let id = existentes.find((e) => (c.doc && digitos(e.documento ?? "") === c.doc) || (!c.doc && norm(e.nome) === norm(c.nome)))?.id;
    const novo = !id;
    if (!id) { id = certo(await db.from("clientes").insert({ nome: c.nome, documento: c.doc, tipo: publico ? "publico" : c.doc?.length === 14 ? "pj" : "pf", area: fim.area, nota_antecipada: publico, exige_boleto: fim.forma === "boleto", exige_relatorio: publico, ativo: fim.mes >= somaMes(ultimo, -5) }).select("id").single(), c.nome)!.id as string; nc++; }
    const contratos = new Map<string, string>();
    if (novo) for (const chave of new Set(c.linhas.map((l) => `${l.area}|${l.classificacao}`))) {
      const ls = c.linhas.filter((l) => `${l.area}|${l.classificacao}` === chave), l = ls.at(-1)!;
      const cheio = ls.findLast((x) => !reduzido.has(x.mes) && x.fatias.length) ?? l;
      const recentes = new Set(ls.filter((x) => x.mes > somaMes(ultimo, -4)).map((x) => x.mes)).size;
      const mensal = l.classificacao === "honorarios" && recentes >= 3 && l.mes >= somaMes(ultimo, -1);
      const nomes: Record<string, string> = { honorarios: mensal ? "Honorários mensais" : "Honorários", exito: "Honorários de êxito", sucumbencia: "Sucumbência", consulta: "Consulta", indicacao: "Indicação" };
      const obs = [reduzido.has(cheio.mes) && "Percentuais lidos de um mês reduzido: conferir com o contrato.", mensal && "Criado pela carga inicial como mensal. Conferir valor, vencimento e se há número certo de parcelas."].filter(Boolean).join(" ");
      const r = await db.rpc("salvar_contrato", { p: { cliente_id: id, titulo: nomes[l.classificacao], area: l.area, classificacao: l.classificacao, modalidade: mensal ? "mensal" : "avulso", valor_parcela: l.valor, dia_vencimento: Number(l.data.slice(8)), inicio: mensal ? somaMes(ultimo, 1) : ls[0].mes, forma: l.forma, emite_nota: !l.recibo && l.conta, status: l.mes >= somaMes(ultimo, -5) ? "ativo" : "encerrado", observacoes: obs || null, distribuicao: cheio.fatias.map((f) => fatia(f, c.nome)), repasses: regra(base.repasses, c.nome).filter((x) => `${x.ate}-01` > ultimo), gerar: false } });
      contratos.set(chave, certo(r, `contrato de ${c.nome}`) as string); nk++;
    }
    for (const l of c.linhas.filter((x) => !jaTem.has(x.mes))) {
      const m = l.mes.slice(0, 7);
      lancar.push({ data: l.data, origem: l.origem, p: { cliente_id: id, contrato_id: contratos.get(`${l.area}|${l.classificacao}`) ?? null, conta_id: l.forma === "dinheiro" ? caixa.id : conta.id, data: l.data, competencia: l.mes, valor: l.valor, area: l.area, classificacao: l.classificacao, forma: l.forma, nota_numero: l.nota, recibo: l.recibo, conta_receita: l.conta, observacao: l.obs, importado: l.mes < desde, distribuicao: l.fatias.map((f) => fatia(f, c.nome)), repasses: regra(base.repasses, c.nome).filter((x) => x.desde <= m && x.ate >= m).map((x) => ({ favorecido: x.favorecido, valor: valorRepasse({ tipo: x.tipo, percentual: x.percentual ?? null, valor: x.valor ?? null, apos_imposto: x.apos_imposto }, l.valor, 0.15), abate_base: x.abate_base })) } });
    }
  }
  function fatia(f: FatiaTexto, nome: string) { return { profissional_id: prof.get(f.sigla) ?? null, caixinha_id: prof.has(f.sigla) ? null : cx.get(f.sigla) ?? null, percentual: f.percentual, junto_salario: base.junto_salario.some((j) => j.sigla === f.sigla && norm(nome).includes(norm(j.cliente))) }; }

  lancar.sort((a, b) => a.data.localeCompare(b.data));
  for (let i = 0; i < lancar.length; i += 8) await Promise.all(lancar.slice(i, i + 8).map(async (x) => {
    let r = await db.rpc("registrar_recebimento", { p: x.p });
    if (r.error && /^A nota /.test(r.error.message)) { avisos.push(`${x.origem}: ${r.error.message} Importei sem a nota.`); r = await db.rpc("registrar_recebimento", { p: { ...x.p, nota_numero: null } }); }
    if (r.error) avisos.push(`${x.origem}: não importei (${r.error.message}).`); else nr++;
  }));

  const mesesD = new Set((await tudo<{ competencia: string; importado: boolean }>("despesas", "id, competencia, importado")).filter((d) => d.importado).map((d) => d.competencia));
  const ds = gastos.filter((g) => !mesesD.has(g.mes) && g.mes <= ultimo).map((g) => {
    const achada = CATEGORIAS.find(([r, c]) => r.test(norm(g.descricao)) && cat.get(c)?.grupo === g.grupo)?.[1] ?? RESERVA[g.grupo];
    return { descricao: g.descricao, categoria_id: cat.get(achada)!.id, valor: g.valor, vencimento: g.data, pago_em: g.data, conta_id: conta.id, importado: true };
  });
  for (let i = 0; i < ds.length; i += 200) certo(await db.from("despesas").insert(ds.slice(i, i + 200)), "despesas");
  console.log(`\nGravado: ${nc} clientes, ${nk} contratos, ${nr} recebimentos, ${ds.length} despesas, ${novas.length} despesas fixas.`);
}
principal().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
