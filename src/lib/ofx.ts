import { centavos } from "./formato";

export type LinhaExtrato = { identificador: string; data: string; valor: number; historico: string; documento: string | null };

/** Lê o OFX 1.x (SGML, sem fechamento de tags) e o 2.x (XML). O Banco do Brasil exporta o 1.x em Windows-1252. */
export function lerOfx(conteudo: ArrayBuffer | string): { conta: string | null; linhas: LinhaExtrato[]; saldo: number | null; repetidas: number } {
  let t = typeof conteudo === "string" ? conteudo : new TextDecoder("utf-8").decode(conteudo);
  if (typeof conteudo !== "string" && t.includes("\ufffd")) t = new TextDecoder("windows-1252").decode(conteudo);
  if (!/<OFX>/i.test(t)) throw new Error("Este arquivo não é um OFX. No site do banco, escolha exportar o extrato no formato OFX (Money).");
  const campo = (bloco: string, nome: string) => bloco.match(new RegExp(`<${nome}>([^<\\r\\n]*)`, "i"))?.[1].trim().replace(/&amp;/g, "&") ?? "";
  const lerNumero = (v: string) => Number(v.includes(",") ? v.replace(/\./g, "").replace(",", ".") : v);

  const vistos = new Map<string, number>();
  let repetidas = 0;
  const linhas: LinhaExtrato[] = [];
  for (const bloco of t.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0])) {
    const d = campo(bloco, "DTPOSTED");
    const valor = centavos(lerNumero(campo(bloco, "TRNAMT")));
    if (!/^\d{8}/.test(d) || !valor || Number.isNaN(valor)) continue;
    const data = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
    const historico = [campo(bloco, "NAME"), campo(bloco, "MEMO")].filter((x, i, a) => x && a.indexOf(x) === i).join(" - ") || "Sem histórico";
    // O banco às vezes repete o FITID em lançamentos distintos; a chave junta data, valor e ordem.
    const base = `${campo(bloco, "FITID") || historico}|${data}|${valor.toFixed(2)}`;
    const n = (vistos.get(base) ?? 0) + 1;
    vistos.set(base, n);
    if (n > 1) repetidas++;
    linhas.push({ identificador: n > 1 ? `${base}#${n}` : base, data, valor, historico, documento: campo(bloco, "CHECKNUM") || null });
  }
  const saldo = campo(t.split(/<LEDGERBAL>/i)[1] ?? "", "BALAMT");
  return { conta: campo(t, "ACCTID") || null, linhas, saldo: saldo ? centavos(lerNumero(saldo)) : null, repetidas };
}

/** Aplicação automática do saldo (varredura diária): entra e sai sem ser receita nem despesa. */
export const ehAplicacaoAutomatica = (historico: string) => /rende\s*f[aá]cil|aplica[cç][aã]o autom|resgate autom|saldo (anterior|do dia)/i.test(historico);
