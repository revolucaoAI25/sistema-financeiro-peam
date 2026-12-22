import { centavos, digitos, lerValor, semAcento } from "./formato";
import { lerOfx, type LinhaExtrato } from "./ofx";

export type Extrato = { conta: string | null; linhas: LinhaExtrato[]; formato: "OFX" | "PDF" | "planilha" };

/** Numera linhas iguais do mesmo arquivo: dois pagamentos do mesmo valor no mesmo dia são dois lançamentos. */
function numerar(prefixo: string, linhas: Omit<LinhaExtrato, "identificador">[]): LinhaExtrato[] {
  const vistos = new Map<string, number>();
  return linhas.map((l) => {
    const base = `${prefixo}|${digitos(l.documento) || semAcento(l.historico)}|${l.data}|${l.valor.toFixed(2)}`;
    const n = (vistos.get(base) ?? 0) + 1;
    vistos.set(base, n);
    return { ...l, identificador: n > 1 ? `${base}#${n}` : base };
  });
}

const DATA = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const iso = (d: string) => d.replace(DATA, "$3-$2-$1");

/**
 * Extrato em PDF do Banco do Brasil. Cada lançamento é uma linha com data, código, histórico, documento e valor;
 * a linha de baixo, sem data, traz quem pagou ou recebeu.
 */
export function lerTextoBB(textos: string[]): Extrato {
  const linhas: Omit<LinhaExtrato, "identificador">[] = [];
  let conta: string | null = null, aberta = false;
  for (const bruto of textos) {
    const t = bruto.replace(/\s+/g, " ").trim();
    const c = t.match(/^Conta corrente (\d[\d.]*-?[\dXx])/);
    if (c) { conta ??= c[1]; continue; }
    const m = t.match(/^(\d{2}\/\d{2}\/\d{4}) (?:\d{2}\/\d{2}\/\d{4} )?(?:\d{4} )?(?:\d{4,5} )?(\d{3}) (.+?) (?:([\d.]+) )?([\d.]*\d,\d{2}) ([CD])(?: [\d.]*\d,\d{2} [CD])?$/);
    if (m) {
      const valor = centavos(lerValor(m[5]) * (m[6] === "D" ? -1 : 1));
      aberta = !!valor && !/saldo anterior|s a l d o/i.test(m[3]);
      if (aberta) linhas.push({ data: iso(m[1]), valor, historico: m[3], documento: m[4] ?? null });
    } else if (/^\d{2}\/\d{2}\/\d{4} /.test(t) || !t) aberta = false;
    else if (aberta) { linhas.at(-1)!.historico += ` - ${t}`; aberta = false; }
  }
  return { conta, linhas: numerar("bb", linhas), formato: "PDF" };
}

/** Texto do PDF linha a linha, na ordem em que se lê. */
export async function textoPdf(conteudo: ArrayBuffer): Promise<string[]> {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(conteudo.slice(0)));
  const saida: string[] = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 80); i++) {
    const { items } = await (await pdf.getPage(i)).getTextContent();
    const linhas: { y: number; partes: [number, string][] }[] = [];
    for (const x of items as { str: string; transform: number[] }[]) {
      if (!x.str?.trim()) continue;
      const y = x.transform[5];
      let l = linhas.find((k) => Math.abs(k.y - y) <= 2);
      if (!l) linhas.push((l = { y, partes: [] }));
      l.partes.push([x.transform[4], x.str]);
    }
    linhas.sort((a, b) => b.y - a.y).forEach((l) => saida.push(l.partes.sort((a, b) => a[0] - b[0]).map((p) => p[1]).join(" ")));
  }
  return saida;
}

const dataDe = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : typeof v === "string" ? (DATA.test(v.trim()) ? iso(v.trim()) : /^\d{4}-\d{2}-\d{2}/.test(v.trim()) ? v.trim().slice(0, 10) : null) : null);

/** Extrato em planilha ou CSV: acha as colunas pelo nome (data, histórico, valor ou crédito/débito). */
export function lerTabela(tabela: unknown[][]): Extrato | null {
  const norma = (v: unknown) => semAcento(String(v ?? "")).trim();
  const topo = tabela.findIndex((l) => l.some((c) => /^(data|dt)/.test(norma(c))) && l.some((c) => /^(valor|credito|entrada)/.test(norma(c))));
  if (topo < 0) return null;
  const cab = tabela[topo].map(norma), acha = (r: RegExp) => cab.findIndex((c) => r.test(c));
  const [cData, cValor, cCred, cDeb, cTipo, cDoc] = [acha(/^(data|dt)/), acha(/^valor/), acha(/^(credito|entrada)/), acha(/^(debito|saida)/), acha(/^(tipo|d\/?c|natureza|inf)/), acha(/documento|^doc/)];
  const cHist = cab.map((c, i) => (/historico|lancamento|descricao|detalhe|favorecido/.test(c) ? i : -1)).filter((i) => i >= 0 && i !== cTipo);
  if (!cHist.length) return null;
  const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? lerValor(v.replace(/[CD]\s*$/i, "")) : NaN);
  const linhas: Omit<LinhaExtrato, "identificador">[] = [];
  for (const l of tabela.slice(topo + 1)) {
    const data = dataDe(l[cData]);
    const historico = [...new Set(cHist.map((i) => String(l[i] ?? "").replace(/\s+/g, " ").trim()).filter(Boolean))].join(" - ");
    if (!data || !historico || /^saldo|s a l d o/i.test(historico)) continue;
    let valor = cValor >= 0 ? num(l[cValor]) : (num(l[cCred]) || 0) - Math.abs(num(l[cDeb]) || 0);
    if (valor > 0 && cValor >= 0 && (/^(d|saida|deb)/.test(norma(l[cTipo])) || /D\s*$/i.test(String(l[cValor])))) valor = -valor;
    if (!valor || Number.isNaN(valor)) continue;
    linhas.push({ data, valor: centavos(valor), historico, documento: cDoc >= 0 ? String(l[cDoc] ?? "").trim() || null : null });
  }
  return linhas.length ? { conta: null, linhas: numerar("tab", linhas), formato: "planilha" } : null;
}

export function lerCsv(texto: string): string[][] {
  const topo = texto.split(/\r?\n/).slice(0, 8).join("\n");
  const sep = [";", "\t", ","].reduce((a, b) => (topo.split(b).length > topo.split(a).length ? b : a));
  const saida: string[][] = [];
  let linha: string[] = [], campo = "", aspas = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (aspas) { if (c === '"' && texto[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') aspas = false; else campo += c; }
    else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ""; }
    else if (c === "\n") { linha.push(campo.replace(/\r$/, "")); saida.push(linha); linha = []; campo = ""; }
    else campo += c;
  }
  if (campo || linha.length) saida.push([...linha, campo]);
  return saida;
}
export function decodificar(conteudo: ArrayBuffer) {
  const t = new TextDecoder("utf-8").decode(conteudo);
  return t.includes("\ufffd") ? new TextDecoder("windows-1252").decode(conteudo) : t;
}
export const extratoOfx = (conteudo: ArrayBuffer | string): Extrato => { const o = lerOfx(conteudo); return { conta: o.conta, linhas: o.linhas, formato: "OFX" }; };

/**
 * O mesmo período pode chegar em OFX hoje e em PDF amanhã, com identificadores diferentes.
 * Para cada dia e valor, só entram as linhas que passam da quantidade já guardada.
 */
export function soNovas<T extends { data: string; valor: number; identificador: string }>(arquivo: T[], guardadas: { data: string; valor: number; identificador: string }[]): T[] {
  const chave = (l: { data: string; valor: number }) => `${l.data}|${l.valor.toFixed(2)}`;
  const ids = new Set(guardadas.map((g) => g.identificador));
  const quantas = new Map<string, number>();
  guardadas.forEach((g) => quantas.set(chave(g), (quantas.get(chave(g)) ?? 0) + 1));
  const novas: T[] = [];
  const porChave = arquivo.reduce((m, l) => m.set(chave(l), [...(m.get(chave(l)) ?? []), l]), new Map<string, T[]>());
  for (const [k, ls] of porChave) {
    let vagas = ls.length - (quantas.get(k) ?? 0);
    for (const l of ls.filter((x) => !ids.has(x.identificador))) if (vagas-- > 0) novas.push(l);
  }
  return novas.sort((a, b) => a.data.localeCompare(b.data));
}
