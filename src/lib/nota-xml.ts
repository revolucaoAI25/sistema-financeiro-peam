import { centavos, digitos } from "./formato";

export type NotaLida = { numero: string; emissao: string; valor: number; documento: string | null; nome: string | null; referencia: string | null };

/** Lê o XML da NFS-e: o do Emissor Nacional e o padrão antigo das prefeituras (ABRASF). Um arquivo pode trazer várias notas. */
export function lerNotaXml(texto: string): NotaLida[] {
  const t = texto.replace(/<(\/?)[\w.-]+:/g, "<$1");
  const campo = (b: string, ...nomes: string[]) => { for (const n of nomes) { const v = b.match(new RegExp(`<${n}(?:\\s[^>]*)?>\\s*(?:<!\\[CDATA\\[)?([^<\\]]+)`, "i"))?.[1].trim(); if (v) return v.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#1?0;|&#xA;/gi, " ").replace(/&amp;/g, "&"); } return null; };
  const bloco = (b: string, ...nomes: string[]) => { for (const n of nomes) { const v = b.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "i"))?.[1]; if (v) return v; } return ""; };
  return [...t.matchAll(/<(infNFSe)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].flatMap(([, , n]) => {
    const tomador = bloco(n, "toma", "TomadorServico", "Tomador");
    const numero = campo(n, "nNFSe", "Numero"), emissao = campo(n, "dhEmi", "DataEmissao", "dhProc", "dCompet")?.slice(0, 10), valor = Number(campo(n, "vServ", "ValorServicos", "vLiq"));
    if (!numero || !/^\d{4}-\d\d-\d\d$/.test(emissao ?? "") || !(valor > 0)) return [];
    return [{ numero, emissao: emissao!, valor: centavos(valor), documento: digitos(campo(tomador, "CNPJ", "CPF")) || null, nome: campo(tomador, "xNome", "RazaoSocial"), referencia: campo(n, "xDescServ", "Discriminacao")?.replace(/\\s\\n|\s+/g, " ").slice(0, 300) ?? null }];
  });
}
