import { describe, expect, it } from "vitest";
import { ehAplicacaoAutomatica, lerOfx } from "@/lib/ofx";
import { sugerir } from "@/lib/conciliacao";

const trn = (d: string, v: string, id: string, memo: string) => `<STMTTRN>\n<TRNTYPE>OTHER\n<DTPOSTED>${d}120000[-3:BRT]\n<TRNAMT>${v}\n<FITID>${id}\n<CHECKNUM>${id}\n<MEMO>${memo}\n</STMTTRN>`;
const ofx = (...t: string[]) => `OFXHEADER:100\nCHARSET:1252\n\n<OFX><BANKACCTFROM><ACCTID>1234-5\n</BANKACCTFROM><BANKTRANLIST>${t.join("\n")}</BANKTRANLIST><LEDGERBAL><BALAMT>150.25\n</LEDGERBAL></OFX>`;

describe("OFX", () => {
  it("lê data, valor, histórico, conta e saldo", () => {
    const r = lerOfx(ofx(trn("20300105", "1500.00", "1", "Pix recebido"), trn("20300106", "-200.50", "2", "Pagamento de boleto")));
    expect(r.conta).toBe("1234-5");
    expect(r.saldo).toBe(150.25);
    expect(r.linhas.map((l) => [l.data, l.valor, l.historico])).toEqual([["2030-01-05", 1500, "Pix recebido"], ["2030-01-06", -200.5, "Pagamento de boleto"]]);
  });
  it("não perde dois lançamentos iguais no mesmo dia e gera a mesma chave ao reimportar", () => {
    const texto = ofx(trn("20300105", "100.00", "9", "Pix"), trn("20300105", "100.00", "9", "Pix"));
    const ids = lerOfx(texto).linhas.map((l) => l.identificador);
    expect(new Set(ids).size).toBe(2);
    expect(lerOfx(texto).linhas.map((l) => l.identificador)).toEqual(ids);
  });
  it("entende acentos em Windows-1252", () => {
    const bytes = Uint8Array.from([...ofx(trn("20300105", "10.00", "1", "DEPÓSITO"))].map((c) => c.charCodeAt(0)));
    expect(lerOfx(bytes.buffer).linhas[0].historico).toBe("DEPÓSITO");
  });
  it("recusa outro tipo de arquivo", () => expect(() => lerOfx("data;valor")).toThrow(/OFX/));
  it("reconhece a aplicação automática", () => { expect(ehAplicacaoAutomatica("BB RENDE FÁCIL")).toBe(true); expect(ehAplicacaoAutomatica("Pix recebido")).toBe(false); });
});

describe("conciliação", () => {
  const l = (id: string, data: string, valor: number, historico = "Pix") => ({ id, data, valor, historico });
  const m = (id: string, data: string, valor: number, favorecido = "Fulano") => ({ id, data, valor, favorecido, descricao: "" });
  it("casa sozinho quando só há um candidato", () => {
    expect(sugerir([l("b", "2030-01-05", 100)], [m("a", "2030-01-06", 100)]).get("b")).toEqual({ movimentos: ["a"], confianca: "certa" });
  });
  it("com valores repetidos, só sugere e usa o nome para escolher", () => {
    const s = sugerir([l("b1", "2030-01-05", 100, "Pix Mariana Alves"), l("b2", "2030-01-05", 100, "Pix Roberto Dias")], [m("r", "2030-01-05", 100, "Roberto Dias"), m("m", "2030-01-05", 100, "Mariana Alves")]);
    expect(s.get("b1")).toEqual({ movimentos: ["m"], confianca: "provavel" });
    expect(s.get("b2")).toEqual({ movimentos: ["r"], confianca: "provavel" });
  });
  it("não casa valores diferentes nem datas distantes", () => {
    expect(sugerir([l("b", "2030-01-05", 100)], [m("a", "2030-01-05", 100.01), m("c", "2030-01-20", 100)]).size).toBe(0);
  });
  it("junta salário e comissão pagos num Pix só", () => {
    expect(sugerir([l("b", "2030-01-10", -700)], [m("s", "2030-01-10", -500), m("c", "2030-01-10", -200)]).get("b")!.movimentos).toEqual(["s", "c"]);
  });
});
