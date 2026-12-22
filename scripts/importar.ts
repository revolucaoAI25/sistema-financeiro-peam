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
import { z } from "zod";
import { reais } from "../src/lib/formato";
import { agrupar, gravarDespesas, gravarReceitas, limparFatias, mesesReduzidos, tudo as ler } from "../src/lib/planilhas/carga";
import { abrirPlanilha, lerDespesas, lerReceita, type Gasto } from "../src/lib/planilhas/ler";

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

const args = process.argv.slice(2);
const pasta = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--desde");
const simular = args.includes("--simular");
const desdeTexto = args.includes("--desde") ? args[args.indexOf("--desde") + 1] : null;
if (!pasta || !fs.existsSync(path.join(pasta, "base.json")) || (desdeTexto !== null && !/^\d{4}-(0[1-9]|1[0-2])$/.test(desdeTexto ?? ""))) { console.error("Uso: npm run importar -- <pasta com base.json e planilhas> [--simular] [--desde AAAA-MM]"); process.exit(1); }
const desde = desdeTexto ? `${desdeTexto}-01` : "9999-01-01";
const avisos: string[] = [];

async function principal() {
  const lida = Base.safeParse(JSON.parse(fs.readFileSync(path.join(pasta!, "base.json"), "utf8")));
  if (!lida.success) throw new Error(`base.json: ${z.prettifyError(lida.error)}`);
  const base = lida.data;
  const arquivos = fs.readdirSync(pasta!).filter((a) => /\.xlsx$/i.test(a) && !a.startsWith("~$")).map((a) => path.join(pasta!, a));
  if (fs.readdirSync(pasta!).some((a) => /\.xls$/i.test(a))) avisos.push("Há arquivos .xls na pasta. Salve como .xlsx para que sejam lidos.");
  const ehReceita = (a: string) => /PLANILHA.*RECEITA(?!.*DESPESA)/i.test(path.basename(a).normalize("NFC"));
  const receitas = (await Promise.all(arquivos.filter(ehReceita).map(async (a) => lerReceita(await abrirPlanilha(fs.readFileSync(a)), path.basename(a), base.apelidos, avisos)))).flat().sort((a, b) => a.mes.localeCompare(b.mes));
  const gastos = (await Promise.all(arquivos.filter((a) => /^DESPESAS/i.test(path.basename(a)) && !/^DESPESAS\s*-/i.test(path.basename(a))).map(async (a) => lerDespesas(await abrirPlanilha(fs.readFileSync(a)), path.basename(a).normalize("NFC"), avisos)))).flat();

  limparFatias(receitas, new Set([...base.profissionais.map((p) => p.sigla), ...base.caixinhas.map((c) => c.sigla)]), base.siglas_ignoradas, avisos);
  const clientes = agrupar(receitas), reduzido = mesesReduzidos(receitas);
  const meses = [...new Set(receitas.map((r) => r.mes))], ultimo = meses.at(-1) ?? "2000-01-01";
  console.log(`Receita: ${receitas.length} lançamentos em ${meses.length} meses, ${reais(receitas.filter((r) => r.conta).reduce((t, r) => t + r.valor, 0))}. ${clientes.length} clientes.`);
  console.log(`Meses com percentual já reduzido pelo fator: ${[...reduzido].map((m) => m.slice(0, 7)).join(", ") || "nenhum"}.`);
  console.log(`Despesas: ${gastos.length} lançamentos.`);

  if (!simular) await gravar(base, clientes, gastos, reduzido, ultimo);
  if (avisos.length) console.log(`\nPara conferir (${avisos.length}):\n- ${avisos.join("\n- ")}`);
  if (simular) console.log("\nSimulação: nada foi gravado.");
}

async function gravar(base: z.infer<typeof Base>, clientes: ReturnType<typeof agrupar>, gastos: Gasto[], reduzido: Set<string>, ultimo: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, chave = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !chave) throw new Error("Preencha NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY em .env.local");
  const db = createClient(url, chave, { auth: { persistSession: false } });
  const certo = <T,>(r: { data: T; error: { message: string } | null }, onde: string) => { if (r.error) throw new Error(`${onde}: ${r.error.message}`); return r.data; };
  const tudo = <T,>(tabela: string, campos: string) => ler<T>(db, tabela, campos);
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

  const jaTem = new Set((await tudo<{ competencia: string }>("recebimentos", "id, competencia")).map((r) => r.competencia));
  const r = await gravarReceitas(db, clientes, { reduzido, ultimo, conta: conta.id, caixa: caixa.id, avisos, historico: (m) => m < desde, pularMes: (m) => jaTem.has(m), repasses: base.repasses, juntoSalario: base.junto_salario, imposto: 0.15 });
  const mesesD = new Set((await tudo<{ competencia: string; importado: boolean }>("despesas", "id, competencia, importado")).filter((d) => d.importado).map((d) => d.competencia));
  const d = await gravarDespesas(db, gastos.filter((g) => !mesesD.has(g.mes) && g.mes <= ultimo), conta.id, avisos);
  console.log(`\nGravado: ${r.novosClientes} clientes, ${r.novosContratos} contratos, ${r.recebimentos} recebimentos, ${d.criadas + d.baixadas} despesas, ${novas.length} despesas fixas.`);
}
principal().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
