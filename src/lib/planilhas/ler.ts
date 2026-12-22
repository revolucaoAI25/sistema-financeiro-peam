import ExcelJS from "exceljs";
import { centavos, digitos, documentoValido, fimDoMes, lerValor, MESES, semAcento } from "../formato";
import { lerTabela } from "../extrato";
import { lerDistribuicao, type FatiaTexto } from "./distribuicao";

/** Leitura das planilhas do escritório. Usado na tela Subir arquivos e na carga inicial. */
export type LinhaReceita = { mes: string; area: string; cliente: string; obs: string | null; doc: string | null; classificacao: string; data: string; valor: number; forma: string; nota: string | null; recibo: boolean; conta: boolean; fatias: FatiaTexto[]; origem: string };
export type Gasto = { mes: string; grupo: string; data: string; descricao: string; valor: number };
export type LinhaCliente = { nome: string; documento: string | null; email: string | null; whatsapp: string | null; contato: string | null; telefone: string | null; cidade: string | null; uf: string | null; endereco: string | null; origem: string };

export async function abrirPlanilha(conteudo: ArrayBuffer | Buffer) { const w = new ExcelJS.Workbook(); await w.xlsx.load(conteudo as ArrayBuffer); return w; }
export const norm = (t: string) => semAcento(t).toUpperCase().replace(/\s+/g, " ").trim();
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
export function lerReceita(w: ExcelJS.Workbook, arquivo: string, apelidos: Record<string, string>, avisos: string[]): LinhaReceita[] {
  const nome = arquivo.normalize("NFC");
  const ano = nome.match(/20\d\d/)?.[0], m = mesNoNome(nome.replace(/.*RECEITA/i, " "));
  if (!ano || !m) { avisos.push(`Arquivo ignorado, sem mês e ano no nome: ${nome}`); return []; }
  const mes = `${ano}-${m}-01`, saida: LinhaReceita[] = [];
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
export function lerDespesas(w: ExcelJS.Workbook, arquivo: string, avisos: string[]): Gasto[] {
  const ano = arquivo.match(/20\d\d/)?.[0], saida: Gasto[] = [];
  if (!ano) { avisos.push(`${arquivo}: falta o ano no nome do arquivo (ex.: DESPESAS - 2026).`); return []; }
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

export const categoriaDoGasto = (g: Gasto, grupoDe: (categoria: string) => string | undefined) => CATEGORIAS.find(([r, c]) => r.test(norm(g.descricao)) && grupoDe(c) === g.grupo)?.[1] ?? RESERVA[g.grupo];

const COLUNAS: [keyof LinhaCliente, RegExp][] = [["documento", /^(CPF|CNPJ|DOCUMENTO)/], ["email", /^E-?MAIL/], ["whatsapp", /^(WHATS|CELULAR)/], ["telefone", /^(TELEFONE|FONE|TEL\b)/], ["contato", /^(CONTATO|RESPONSAVEL|FALAR COM)/], ["cidade", /^(CIDADE|MUNICIPIO)/], ["uf", /^(UF|ESTADO)/], ["endereco", /^ENDERECO/], ["nome", /^(NOME|CLIENTE|RAZAO)/]];
/** Lista de clientes com as colunas em qualquer ordem. */
export function lerClientes(tabela: unknown[][], arquivo: string, avisos: string[]): LinhaCliente[] {
  const topo = tabela.findIndex((l) => { const t = l.map((x) => norm(texto(x))); return t.some((x) => COLUNAS[8][1].test(x)) && COLUNAS.slice(0, 5).some(([, r]) => t.some((x) => r.test(x))); });
  if (topo < 0) return [];
  const cab = tabela[topo].map((x) => norm(texto(x)));
  const onde = Object.fromEntries(COLUNAS.map(([k, r]) => [k, cab.findIndex((x) => r.test(x))])) as Record<keyof LinhaCliente, number>;
  return tabela.slice(topo + 1).flatMap((l, i) => {
    const v = (k: keyof LinhaCliente) => (onde[k] >= 0 ? texto(l[onde[k]]).replace(/\s+/g, " ") || null : null), nome = v("nome"), origem = `linha ${topo + i + 2}`;
    if (!nome) return [];
    let doc = digitos(v("documento")) || null;
    if (doc && doc.length < 11) doc = doc.padStart(11, "0"); else if (doc && doc.length > 11 && doc.length < 14) doc = doc.padStart(14, "0"); // o Excel come os zeros da frente
    if (doc && !documentoValido(doc)) { avisos.push(`${arquivo}, ${origem}: CPF ou CNPJ inválido de ${nome}. Entrou sem ele.`); doc = null; }
    const email = v("email");
    if (email && !/^\S+@\S+\.\S+$/.test(email)) avisos.push(`${arquivo}, ${origem}: e-mail estranho de ${nome}.`);
    const fone = (k: "whatsapp" | "telefone") => { const n = digitos(v(k)).replace(/^55(?=\d{10,11}$)/, ""); return n.length >= 10 && n.length <= 11 ? n : null; };
    return [{ nome: nomeProprio(nome), documento: doc, email: email && /^\S+@\S+\.\S+$/.test(email) ? email : null, whatsapp: fone("whatsapp"), telefone: fone("telefone"), contato: v("contato"), cidade: v("cidade"), uf: v("uf")?.slice(0, 2).toUpperCase() ?? null, endereco: v("endereco"), origem }];
  });
}
export const tabelaDe = (f: ExcelJS.Worksheet): unknown[][] => { const s: unknown[][] = []; f.eachRow((r) => s.push(Array.from({ length: Math.min(30, r.cellCount) }, (_, i) => valorDe(r.getCell(i + 1).value)))); return s; };

/** Descobre de que planilha se trata pelo conteúdo, não pelo nome. */
export function reconhecer(w: ExcelJS.Workbook): "receita" | "despesas" | "extrato" | "clientes" | null {
  const t = tabelaDe(w.worksheets[0]).slice(0, 60), junto = t.map((l) => l.map((x) => norm(texto(x))).join("|"));
  if (junto.some((l) => /ADVOGADOS ASSOCIADOS\s*-/.test(l)) && junto.some((l) => /CLIENTE/.test(l) && /VALOR/.test(l) && /NOTA/.test(l))) return "receita";
  if (w.worksheets.some((f) => { const c = tabelaDe(f).map((l) => texto(l[0])); return SECOES.filter(([r]) => c.some((x) => r.test(x))).length >= 3; })) return "despesas";
  if (lerTabela(tabelaDe(w.worksheets[0]))) return "extrato";
  return lerClientes(tabelaDe(w.worksheets[0]), "", []).length ? "clientes" : null;
}
