import type { SupabaseClient } from "@supabase/supabase-js";
import { valorRepasse } from "../calculo";
import { digitos, documentoValido, semAcento, somaMes } from "../formato";
import { categoriaDoGasto, norm, type Gasto, type LinhaCliente, type LinhaReceita } from "./ler";
import type { FatiaTexto } from "./distribuicao";

/** Grava o que foi lido das planilhas. Serve à tela Subir arquivos (com o acesso de quem está usando) e à carga inicial. */
type Db = Pick<SupabaseClient, "from" | "rpc">;
export type RegraRepasse = { cliente: string; favorecido: string; tipo: "percentual" | "fixo"; percentual?: number; valor?: number; apos_imposto: boolean; abate_base: boolean; desde: string; ate: string };
type Grupo = { nome: string; doc: string | null; linhas: LinhaReceita[] };

const certo = <T,>(r: { data: T; error: { message: string } | null }, onde: string) => { if (r.error) throw new Error(`${onde}: ${r.error.message}`); return r.data; };
export async function tudo<T>(db: Db, tabela: string, campos: string, filtro?: (q: ReturnType<ReturnType<Db["from"]>["select"]>) => unknown): Promise<T[]> {
  const s: T[] = [];
  for (let i = 0; ; i += 1000) {
    const q = db.from(tabela).select(campos);
    const p = certo(await ((filtro ? filtro(q as never) : q) as typeof q).order("id").range(i, i + 999), tabela) as T[];
    s.push(...p);
    if (p.length < 1000) return s;
  }
}

/** Tira siglas que não são da equipe e distribuições impossíveis; o que sai vira aviso. */
export function limparFatias(receitas: LinhaReceita[], siglas: Set<string>, ignoradas: string[], avisos: string[]) {
  const estranhas = new Map<string, number>();
  for (const r of receitas) {
    r.fatias.filter((f) => !siglas.has(f.sigla) && !ignoradas.includes(f.sigla)).forEach((f) => estranhas.set(f.sigla, (estranhas.get(f.sigla) ?? 0) + 1));
    r.fatias = r.fatias.filter((f) => siglas.has(f.sigla));
    if (r.fatias.reduce((t, f) => t + f.percentual, 0) > 1) { avisos.push(`${r.origem}: distribuição de ${r.cliente} passa de 100%. Entra sem distribuição.`); r.fatias = []; }
  }
  estranhas.forEach((q, s) => avisos.push(`A sigla ${s} aparece ${q} ${q === 1 ? "vez" : "vezes"} e não é de ninguém da equipe. Ficou de fora.`));
}
/** Mesmo CPF/CNPJ = mesmo cliente; sem documento válido, vale o nome. */
export function agrupar(receitas: LinhaReceita[]): Grupo[] {
  const clientes = new Map<string, Grupo>(), porNome = new Map<string, string>();
  for (const r of receitas) {
    const doc = r.doc && documentoValido(r.doc) ? digitos(r.doc) : null, nome = norm(r.cliente);
    const chave = doc ?? porNome.get(nome) ?? nome;
    if (doc && !porNome.has(nome)) porNome.set(nome, doc);
    const c = clientes.get(chave) ?? { nome: r.cliente, doc, linhas: [] };
    c.nome = r.cliente; c.linhas.push(r); clientes.set(chave, c);
  }
  // nomes que apareceram sem documento antes de aparecer com ele
  for (const [k, c] of clientes) { const doc = porNome.get(k); if (doc && doc !== k && clientes.has(doc)) { const d = clientes.get(doc)!; d.linhas = [...c.linhas, ...d.linhas].sort((a, b) => a.mes.localeCompare(b.mes)); clientes.delete(k); } }
  return [...clientes.values()];
}
/** Mês em que os percentuais foram reduzidos: a maioria não é múltiplo de 0,5%. */
export const mesesReduzidos = (receitas: LinhaReceita[]) => new Set([...new Set(receitas.map((r) => r.mes))].filter((m) => { const p = receitas.filter((r) => r.mes === m).flatMap((r) => r.fatias.map((f) => f.percentual * 200)); return p.length > 0 && p.filter((x) => Math.abs(x - Math.round(x)) < 1e-6).length / p.length < 0.7; }));

type Existente = { id: string; cliente_id: string; data: string; valor: number };
/** Quantas linhas da planilha já estão no sistema (mesmo cliente, dia e valor), respeitando repetições. */
export function separarNovas(linhas: LinhaReceita[], doCliente: Existente[]) {
  const vagas = new Map<string, number>();
  doCliente.forEach((e) => { const k = `${e.data}|${Number(e.valor).toFixed(2)}`; vagas.set(k, (vagas.get(k) ?? 0) + 1); });
  return linhas.filter((l) => { const k = `${l.data}|${l.valor.toFixed(2)}`, n = vagas.get(k) ?? 0; if (n) vagas.set(k, n - 1); return !n; });
}
export const acharCliente = <T extends { nome: string; documento: string | null }>(lista: T[], c: { nome: string; doc: string | null }) =>
  lista.find((e) => c.doc && digitos(e.documento) === c.doc) ?? lista.find((e) => (!c.doc || !digitos(e.documento)) && norm(e.nome) === norm(c.nome));

export async function gravarReceitas(db: Db, grupos: Grupo[], o: {
  reduzido: Set<string>; ultimo: string; conta: string; caixa: string; avisos: string[];
  /** Linha de mês histórico entra com o percentual da planilha, sem fator e sem gerar repasse. */
  historico: (mes: string) => boolean; pularMes?: (mes: string) => boolean; repasses?: RegraRepasse[]; juntoSalario?: { cliente: string; sigla: string }[]; imposto: number;
}) {
  const [prof, cx] = [new Map((await tudo<{ id: string; sigla: string }>(db, "profissionais", "id, sigla")).map((p) => [p.sigla, p.id])), new Map((await tudo<{ id: string; sigla: string }>(db, "caixinhas", "id, sigla")).map((c) => [c.sigla, c.id]))];
  const existentes = await tudo<{ id: string; nome: string; documento: string | null }>(db, "clientes", "id, nome, documento");
  const meses = grupos.flatMap((g) => g.linhas.map((l) => l.mes)).sort();
  const lancados = meses.length ? await tudo<Existente>(db, "recebimentos", "id, cliente_id, data, valor", (q) => q.gte("competencia", meses[0]).lte("competencia", meses.at(-1)!)) : [];
  type K = { id: string; cliente_id: string; area: string; classificacao: string; status: string; contrato_repasses: RegraRepasse[]; contrato_distribuicao: { profissional_id: string | null; caixinha_id: string | null; junto_salario: boolean }[] };
  const antigos = await tudo<K>(db, "contratos", "id, cliente_id, area, classificacao, status, contrato_repasses(*), contrato_distribuicao(profissional_id, caixinha_id, junto_salario)");
  const titulos = await tudo<{ id: string; cliente_id: string; contrato_id: string | null; saldo: number; vencimento: string; nota_id: string | null }>(db, "v_titulos", "id, cliente_id, contrato_id, saldo, vencimento, nota_id", (q) => q.in("situacao", ["aberto", "parcial", "atrasado"]));
  const regra = (nome: string) => (o.repasses ?? []).filter((r) => norm(nome).includes(norm(r.cliente)));
  const fatia = (f: FatiaTexto, nome: string, k?: K) => {
    const profissional_id = prof.get(f.sigla) ?? null, caixinha_id = profissional_id ? null : (cx.get(f.sigla) ?? null);
    return { profissional_id, caixinha_id, percentual: f.percentual, junto_salario: !!k?.contrato_distribuicao.some((d) => d.junto_salario && d.profissional_id === profissional_id) || (o.juntoSalario ?? []).some((j) => j.sigla === f.sigla && norm(nome).includes(norm(j.cliente))) };
  };
  let novosClientes = 0, novosContratos = 0, recebimentos = 0, repetidos = 0;
  const lancar: { data: string; p: Record<string, unknown>; origem: string }[] = [];

  for (const c of grupos) {
    const publico = /^(PREF|MUNICIPIO|CAMARA MUN)/.test(norm(c.nome)), fim = c.linhas.at(-1)!;
    let id = acharCliente(existentes, c)?.id;
    const novo = !id;
    if (!id) { id = certo(await db.from("clientes").insert({ nome: c.nome, documento: c.doc, tipo: publico ? "publico" : c.doc?.length === 14 ? "pj" : "pf", area: fim.area, nota_antecipada: publico, exige_boleto: fim.forma === "boleto", exige_relatorio: publico, ativo: fim.mes >= somaMes(o.ultimo, -5) }).select("id").single(), c.nome)!.id as string; novosClientes++; }
    const contratos = new Map<string, string>(), dele = antigos.filter((k) => k.cliente_id === id).sort((a, b) => Number(b.status === "ativo") - Number(a.status === "ativo"));
    dele.forEach((k) => { const chave = `${k.area}|${k.classificacao}`; if (!contratos.has(chave)) contratos.set(chave, k.id); });
    if (novo) for (const chave of new Set(c.linhas.map((l) => `${l.area}|${l.classificacao}`))) {
      const ls = c.linhas.filter((l) => `${l.area}|${l.classificacao}` === chave), l = ls.at(-1)!;
      const cheio = ls.findLast((x) => !o.reduzido.has(x.mes) && x.fatias.length) ?? l;
      const recentes = new Set(ls.filter((x) => x.mes > somaMes(o.ultimo, -4)).map((x) => x.mes)).size;
      const mensal = l.classificacao === "honorarios" && recentes >= 3 && l.mes >= somaMes(o.ultimo, -1);
      const nomes: Record<string, string> = { honorarios: mensal ? "Honorários mensais" : "Honorários", exito: "Honorários de êxito", sucumbencia: "Sucumbência", consulta: "Consulta", indicacao: "Indicação" };
      const obs = [o.reduzido.has(cheio.mes) && "Percentuais lidos de um mês reduzido: conferir com o contrato.", mensal && "Criado a partir da planilha como mensal. Conferir valor, vencimento e se há número certo de parcelas."].filter(Boolean).join(" ");
      const r = await db.rpc("salvar_contrato", { p: { cliente_id: id, titulo: nomes[l.classificacao], area: l.area, classificacao: l.classificacao, modalidade: mensal ? "mensal" : "avulso", valor_parcela: l.valor, dia_vencimento: Number(l.data.slice(8)), inicio: mensal ? somaMes(o.ultimo, 1) : ls[0].mes, forma: l.forma, emite_nota: !l.recibo && l.conta, status: l.mes >= somaMes(o.ultimo, -5) ? "ativo" : "encerrado", observacoes: obs || null, distribuicao: cheio.fatias.map((f) => fatia(f, c.nome)), repasses: regra(c.nome).filter((x) => `${x.ate}-01` > o.ultimo), gerar: false } });
      contratos.set(chave, certo(r, `contrato de ${c.nome}`) as string); novosContratos++;
    }
    const candidatas = c.linhas.filter((x) => !o.pularMes?.(x.mes)), novas = separarNovas(candidatas, lancados.filter((x) => x.cliente_id === id));
    repetidos += candidatas.length - novas.length;
    for (const l of novas) {
      const m = l.mes.slice(0, 7), contrato_id = contratos.get(`${l.area}|${l.classificacao}`) ?? null, k = dele.find((x) => x.id === contrato_id), importado = o.historico(l.mes);
      const regras = k?.contrato_repasses.length ? k.contrato_repasses : regra(c.nome).filter((x) => x.desde <= m && x.ate >= m);
      // Mês corrente: se havia parcela em aberto deste valor, ela recebe a baixa e não fica como atraso.
      const i = importado ? -1 : titulos.findIndex((t) => t.cliente_id === id && Number(t.saldo) === l.valor && t.vencimento <= somaMes(l.mes, 2) && t.vencimento >= somaMes(l.mes, -6));
      const titulo = i >= 0 ? titulos.splice(i, 1)[0] : null;
      lancar.push({ data: l.data, origem: l.origem, p: { cliente_id: id, contrato_id: titulo?.contrato_id ?? contrato_id, titulo_id: titulo?.id ?? null, nota_id: l.nota ? null : (titulo?.nota_id ?? null), conta_id: l.forma === "dinheiro" ? o.caixa : o.conta, data: l.data, competencia: l.mes, valor: l.valor, area: l.area, classificacao: l.classificacao, forma: l.forma, nota_numero: l.nota, recibo: l.recibo, conta_receita: l.conta, observacao: l.obs, importado, distribuicao: l.fatias.map((f) => fatia(f, c.nome, k)), repasses: regras.map((x) => ({ favorecido: x.favorecido, valor: valorRepasse({ tipo: x.tipo, percentual: x.percentual ?? null, valor: x.valor ?? null, apos_imposto: x.apos_imposto }, l.valor, o.imposto), abate_base: x.abate_base })) } });
    }
  }
  lancar.sort((a, b) => a.data.localeCompare(b.data));
  for (let i = 0; i < lancar.length; i += 8) await Promise.all(lancar.slice(i, i + 8).map(async (x) => {
    let r = await db.rpc("registrar_recebimento", { p: x.p });
    if (r.error && /^A nota /.test(r.error.message)) { o.avisos.push(`${x.origem}: ${r.error.message} Entrou sem a nota.`); r = await db.rpc("registrar_recebimento", { p: { ...x.p, nota_numero: null } }); }
    if (r.error) o.avisos.push(`${x.origem}: não entrou (${r.error.message}).`); else recebimentos++;
  }));
  return { novosClientes, novosContratos, recebimentos, repetidos };
}

/** Despesas pagas. Se a conta já estava em aberto no sistema (fixa do mês), ela é paga em vez de duplicar. */
export async function gravarDespesas(db: Db, gastos: Gasto[], conta: string, avisos: string[]) {
  if (!gastos.length) return { criadas: 0, baixadas: 0, repetidas: 0 };
  const cat = new Map((await tudo<{ id: string; nome: string; grupo: string; percentual_parceiro: number }>(db, "categorias", "id, nome, grupo, percentual_parceiro")).map((c) => [c.nome, c]));
  const meses = gastos.map((g) => g.mes).sort();
  type D = { id: string; descricao: string; valor: number; valor_parceiro: number; competencia: string; pago_em: string | null; categoria_id: string };
  const ja = await tudo<D>(db, "despesas", "id, descricao, valor, valor_parceiro, competencia, pago_em, categoria_id", (q) => q.gte("competencia", meses[0]).lte("competencia", meses.at(-1)!));
  const pagas = ja.filter((d) => d.pago_em), abertas = ja.filter((d) => !d.pago_em);
  const tirar = (l: D[], f: (d: D) => boolean) => { const i = l.findIndex(f); return i < 0 ? null : l.splice(i, 1)[0]; };
  const palavras = (t: string) => semAcento(t).split(/[^a-z]+/).filter((p) => p.length > 3);
  const novas: Record<string, unknown>[] = [];
  let baixadas = 0, repetidas = 0;
  for (const g of gastos) {
    if (tirar(pagas, (d) => d.competencia === g.mes && Number(d.valor) === g.valor && norm(d.descricao) === norm(g.descricao))) { repetidas++; continue; }
    const categoria = cat.get(categoriaDoGasto(g, (c) => cat.get(c)?.grupo))!, ps = palavras(g.descricao);
    const aberta = tirar(abertas, (d) => d.competencia === g.mes && Number(d.valor) === g.valor) ?? tirar(abertas, (d) => d.competencia === g.mes && d.categoria_id === categoria.id && palavras(d.descricao).some((p) => ps.includes(p)));
    if (aberta) {
      const r = await db.from("despesas").update({ pago_em: g.data, conta_id: conta, valor: g.valor, valor_parceiro: Math.round((Number(aberta.valor_parceiro) / Number(aberta.valor)) * g.valor * 100) / 100 }).eq("id", aberta.id);
      if (r.error) avisos.push(`${g.descricao}: não entrou (${r.error.message}).`); else baixadas++;
      continue;
    }
    novas.push({ descricao: g.descricao, categoria_id: categoria.id, valor: g.valor, vencimento: g.data, pago_em: g.data, conta_id: conta, importado: true });
  }
  for (let i = 0; i < novas.length; i += 200) certo(await db.from("despesas").insert(novas.slice(i, i + 200)), "despesas");
  return { criadas: novas.length, baixadas, repetidas };
}

/** Cria quem falta e completa o cadastro de quem já existe. Nunca apaga o que está preenchido no sistema. */
export async function gravarClientes(db: Db, linhas: LinhaCliente[], avisos: string[]) {
  const lista = await tudo<Record<string, string | null> & { id: string; nome: string; documento: string | null }>(db, "clientes", "id, nome, documento, email, whatsapp, telefone, contato, cidade, uf, endereco");
  let criados = 0, atualizados = 0, iguais = 0;
  for (const { origem, ...l } of linhas) {
    const atual = acharCliente(lista, { nome: l.nome, doc: l.documento });
    if (atual) {
      const muda = Object.fromEntries(Object.entries(l).filter(([k, v]) => k !== "nome" && v && v !== atual[k] && (k !== "documento" || !digitos(atual.documento))));
      if (!Object.keys(muda).length) { iguais++; continue; }
      const r = await db.from("clientes").update(muda).eq("id", atual.id);
      if (r.error) avisos.push(`${origem}: ${l.nome} não foi atualizado (${r.error.message}).`); else atualizados++;
    } else {
      const publico = /^(PREF|MUNICIPIO|CAMARA MUN)/.test(norm(l.nome));
      const r = await db.from("clientes").insert({ ...l, tipo: publico ? "publico" : l.documento?.length === 14 ? "pj" : "pf", area: publico ? "publico" : "privado", nota_antecipada: publico, exige_relatorio: publico }).select("id").single();
      if (r.error) avisos.push(`${origem}: ${l.nome} não entrou (${r.error.message}).`); else { criados++; lista.push({ ...l, id: r.data.id }); }
    }
  }
  return { criados, atualizados, iguais };
}
