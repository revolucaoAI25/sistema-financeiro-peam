import { expect, it } from "vitest";
import { linkWhatsapp, montarMensagem } from "@/lib/mensagens";
import type { Configuracao } from "@/lib/tipos";

const cfg = { escritorio_nome: "Escritório", chave_pix: null, modelo_nota: "Olá, {contato}!\n\nNota {nota}, valor {valor}, vence {vencimento}.\nChave Pix: {pix}\n\n{escritorio}", modelo_lembrete: "", modelo_cobranca: "" } as unknown as Configuracao;
const t = { cliente: "Cliente X", contato: null, referencia: "Mensal - 01/2030", saldo: 1500, vencimento: "2030-01-10", nota_numero: "77" };

it("preenche o modelo e tira a linha do Pix quando não há chave", () => {
  expect(montarMensagem("nota", t, cfg)).toBe("Olá, Cliente X!\n\nNota nº 77, valor R$\u00a01.500,00, vence 10/01/2030.\n\nEscritório");
  expect(montarMensagem("nota", t, { ...cfg, chave_pix: "abc" })).toContain("Chave Pix: abc");
});
it("codifica o link do WhatsApp", () => expect(linkWhatsapp("(31) 9", "a&b c")).toBe("https://wa.me/319?text=a%26b%20c"));
