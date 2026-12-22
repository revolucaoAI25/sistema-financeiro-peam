import { data, digitos, reais } from "./formato";
import type { Configuracao, Titulo } from "./tipos";

export type TipoMensagem = "nota" | "lembrete" | "cobranca";
export function montarMensagem(tipo: TipoMensagem, t: Pick<Titulo, "cliente" | "contato" | "referencia" | "saldo" | "vencimento" | "nota_numero">, cfg: Configuracao) {
  const modelo = { nota: cfg.modelo_nota, lembrete: cfg.modelo_lembrete, cobranca: cfg.modelo_cobranca }[tipo];
  const valores: Record<string, string> = {
    contato: t.contato || t.cliente, cliente: t.cliente, referencia: t.referencia, valor: reais(t.saldo), vencimento: data(t.vencimento), nota: t.nota_numero ? `nº ${t.nota_numero}` : "", pix: cfg.chave_pix ?? "", escritorio: cfg.escritorio_nome,
  };
  // Linha que depende de um dado não preenchido some inteira (ex.: "Chave Pix: ").
  return modelo.split("\n").filter((l) => !/\{pix\}/.test(l) || valores.pix).join("\n")
    .replace(/\{(\w+)\}/g, (m, k: string) => valores[k] ?? m).replace(/ {2,}/g, " ").replace(/ ([,.])/g, "$1").replace(/\n{3,}/g, "\n\n").trim();
}
export const linkWhatsapp = (numero: string, texto: string) => `https://wa.me/${digitos(numero)}?text=${encodeURIComponent(texto)}`;
export const linkEmail = (email: string, assunto: string, texto: string) => `mailto:${encodeURIComponent(email).replace("%40", "@")}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(texto)}`;
