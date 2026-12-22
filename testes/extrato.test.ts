import { describe, expect, it } from "vitest";
import { lerCsv, lerTabela, lerTextoBB, soNovas } from "@/lib/extrato";
import { documentosEm, propor, type Contexto } from "@/lib/propostas";

const pagina = [
  "Conta corrente 12345-6 ESCRITORIO EXEMPLO", "30/09/2026 0000 00000 000 Saldo Anterior 0,00 C",
  "01/10/2026 0000 11111 821 Pix - Recebido 11.111.111.111.111 50.000,00 C", "01/10 12:19 11222333000181 EMPRESA MOD",
  "02/10/2026 0000 22222 624 Cobrança com Registro 22.222.222.222.222 2.600,00 C",
  "02/10/2026 0000 33333 124 Tarifa Liquid CBR Com Reg 333.333.333.333 1,99 D", "Tar. agrupadas - ocorrencia 01/10/2026",
  "02/10/2026 0000 00000 351 BB Rende Fácil 9.903 1.234,56 D 0,00 C", "Rende Facil",
];
describe("extrato", () => {
  it("lê o PDF do Banco do Brasil", () => {
    const e = lerTextoBB(pagina);
    expect(e.conta).toBe("12345-6");
    expect(e.linhas.map((l) => [l.data, l.valor, l.historico])).toEqual([
      ["2026-10-01", 50000, "Pix - Recebido - 01/10 12:19 11222333000181 EMPRESA MOD"], ["2026-10-02", 2600, "Cobrança com Registro"],
      ["2026-10-02", -1.99, "Tarifa Liquid CBR Com Reg - Tar. agrupadas - ocorrencia 01/10/2026"], ["2026-10-02", -1234.56, "BB Rende Fácil - Rende Facil"],
    ]);
  });
  it("lê CSV com colunas em qualquer ordem e sinal separado", () => {
    const e = lerTabela(lerCsv('"Data";"Lançamento";"Detalhes";"Valor";"Tipo Lançamento"\n"01/10/2026";"Pix - Enviado";"FULANO; SÓCIO";"1.240,00";"Saída"\n"02/10/2026";"Saldo do dia";"";"10,00";""\n"02/10/2026";"Pix - Recebido";"BELTRANO";"99,90";"Entrada"'))!;
    expect(e.linhas.map((l) => [l.data, l.valor, l.historico])).toEqual([["2026-10-01", -1240, "Pix - Enviado - FULANO; SÓCIO"], ["2026-10-02", 99.9, "Pix - Recebido - BELTRANO"]]);
  });
  it("não duplica o período que já veio em outro formato", () => {
    const l = (identificador: string, valor: number) => ({ identificador, valor, data: "2026-10-01" });
    expect(soNovas([l("bb1", 10), l("bb2", 10), l("bb3", 5)], [l("ofx1", 10)]).map((x) => x.valor)).toEqual([10, 5]);
    expect(soNovas([l("bb1", 10)], [l("ofx1", 10)])).toEqual([]);
    expect(soNovas([l("a", 10), l("b", 10)], [l("a", 10), l("b", 10)])).toEqual([]);
  });
});

const ctx = (x: Partial<Contexto>): Contexto => ({ movimentos: [], clientes: [], contratos: [], titulos: [], despesas: [], passado: [], parceiro: "Alfa e Beta", ...x });
const linha = (valor: number, historico: string, id = "l1", data = "2026-10-05") => ({ id, data, valor, historico });
const cli = [{ id: "c1", nome: "Empresa Modelo Ltda", documento: "11.222.333/0001-81" }, { id: "c2", nome: "Prefeitura de Rio Exemplar", documento: null }, { id: "c3", nome: "José Almeida Penaforte", documento: "012.345.678-90" }];
const tit = (id: string, cliente_id: string, saldo: number, vencimento = "2026-10-05") => ({ id, cliente_id, contrato_id: `k-${cliente_id}`, referencia: `Parcela ${id}`, vencimento, saldo });
describe("propostas do extrato", () => {
  it("acha CPF com zeros à esquerda e ignora data e hora", () => expect(documentosEm("Pix - Recebido - 01/10 12:19 00001234567890 JOSE")).toEqual(["1234567890"]));
  it("reconhece o cliente pelo documento e dá baixa na parcela do mesmo valor", () => {
    const p = propor([linha(1500, "Pix - Recebido - 05/10 10:00 11222333000181 EMPRESA MOD")], ctx({ clientes: cli, titulos: [tit("t1", "c1", 1500), tit("t2", "c2", 1500)] })).get("l1");
    expect(p).toMatchObject({ tipo: "receber", cliente_id: "c1", titulo_id: "t1", contrato_id: "k-c1", confianca: "certa" });
  });
  it("valor diferente da parcela fica como sugestão", () => {
    expect(propor([linha(1400, "Pix - Recebido - 05/10 10:00 11222333000181 EMPRESA MOD")], ctx({ clientes: cli, titulos: [tit("t1", "c1", 1500)] })).get("l1")).toMatchObject({ titulo_id: "t1", confianca: "provavel" });
  });
  it("só o nome nunca é certeza; na segunda vez, sim", () => {
    const l = linha(900, "Transferência recebida - 05/10 15:19 PREF M RIO EXEMPLAR FPM"), titulos = [tit("t2", "c2", 900)];
    expect(propor([l], ctx({ clientes: cli, titulos })).get("l1")).toMatchObject({ cliente_id: "c2", confianca: "provavel" });
    expect(propor([l], ctx({ clientes: cli, titulos, passado: [{ historico: "Transferência recebida - 08/09 11:02 PREF M RIO EXEMPLAR FPM", cliente_id: "c2", despesa: null }] })).get("l1")).toMatchObject({ confianca: "certa" });
  });
  it("boleto sem nome: certo só quando um cliente tem parcela daquele valor", () => {
    const l = linha(2600, "Cobrança com Registro");
    expect(propor([l], ctx({ clientes: cli, titulos: [tit("t1", "c1", 2600)] })).get("l1")).toMatchObject({ titulo_id: "t1", confianca: "certa" });
    expect(propor([l], ctx({ clientes: cli, titulos: [tit("t1", "c1", 2600), tit("t3", "c3", 2600)] })).get("l1")).toMatchObject({ confianca: "provavel" });
    expect(propor([l, linha(2600, "Cobrança com Registro", "l2")], ctx({ clientes: cli, titulos: [tit("t1", "c1", 2600)] })).get("l1")).toMatchObject({ confianca: "provavel" });
  });
  it("a mesma parcela não é usada em duas linhas", () => {
    const h = "Pix - Recebido - 05/10 10:00 11222333000181 EMPRESA MOD";
    const p = propor([linha(1500, h), linha(1500, h, "l2")], ctx({ clientes: cli, titulos: [tit("t1", "c1", 1500)] }));
    expect(p.get("l1")).toMatchObject({ titulo_id: "t1" });
    expect(p.get("l2")).toMatchObject({ titulo_id: null, confianca: "provavel" });
  });
  it("paga a conta pelo nome e valor, e soma salário com comissão", () => {
    const d = (id: string, descricao: string, valor: number, fornecedor: string | null = null) => ({ id, descricao, fornecedor, valor, vencimento: "2026-10-05" });
    expect(propor([linha(-512.3, "Pix - Enviado - 02/10 16:36 MARTINA RIBEIRO")], ctx({ despesas: [d("d1", "Faxina Martina", 512.3), d("d2", "Outra", 512.3)] })).get("l1")).toMatchObject({ tipo: "pagar", despesas: ["d1"], confianca: "certa" });
    expect(propor([linha(-300, "Pix - Enviado - 02/10 16:36 RENATO PENAFORTE")], ctx({ despesas: [d("d1", "Salário", 100, "Renato Penaforte"), d("d2", "Comissão", 200, "Renato Penaforte")] })).get("l1")).toMatchObject({ despesas: ["d1", "d2"], confianca: "certa" });
  });
  it("não paga a conta do mês seguinte com o extrato deste mês", () => {
    const despesas = [{ id: "d1", descricao: "Alarme Emvile", fornecedor: null, valor: 187, vencimento: "2026-11-05" }];
    expect(propor([linha(-187, "Pagamento de Boleto - EMVILE PATRULHA")], ctx({ despesas })).get("l1")).toBeUndefined();
  });
  it("avisa quando o valor já foi lançado com outra data", () => {
    const movimentos = [{ id: "m1", data: "2026-10-20", valor: -187, favorecido: "Emvile", descricao: "Alarme" }];
    expect(propor([linha(-187, "Pagamento de Boleto - EMVILE PATRULHA")], ctx({ movimentos })).get("l1")).toMatchObject({ tipo: "lancado", confianca: "provavel" });
  });
  it("tarifa fica só no espelho, e despesa conhecida é repetida", () => {
    expect(propor([linha(-1.99, "Tarifa Liquid CBR Com Reg")], ctx({})).get("l1")).toMatchObject({ tipo: "movimento", confianca: "certa" });
    const despesa = { descricao: "Impressora", fornecedor: "MAF", categoria_id: "imp", parte_parceiro: 0.4 };
    expect(propor([linha(-505, "Pagamento de Boleto - MAFRA SOLUCOES")], ctx({ passado: [{ historico: "Pagamento de Boleto - MAFRA SOLUCOES", cliente_id: null, despesa }] })).get("l1")).toMatchObject({ tipo: "despesa", categoria_id: "imp", confianca: "provavel" });
  });
  it("sem pista nenhuma, não inventa", () => expect(propor([linha(777, "TED Transf.Eletr.Disponiv")], ctx({ clientes: cli })).size).toBe(0));
  it("Pix do escritório parceiro é reembolso, não honorário", () => expect(propor([linha(4880.3, "Pix - Recebido - 06/10 01:33 99888777000166 ALFA E BETA")], ctx({ parceiro: "Alfa e Beta" })).get("l1")).toMatchObject({ tipo: "parceiro" }));
});
