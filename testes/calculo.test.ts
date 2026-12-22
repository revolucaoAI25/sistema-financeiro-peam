import { describe, expect, it } from "vitest";
import { calcularComissoes, calcularFator, cotasDoMes, montarPagamentos, percentualDoMes, valorRepasse, type Profissional, type RecebimentoCalculo } from "@/lib/calculo";
import { centavos, soma } from "@/lib/formato";

const P = { imposto: 0.15, reserva_caixa: 0.02, teto_distribuicao: 0.5, fator_automatico: true, fator_inclui_parceiro: false };
const prof = (id: string, extra: Partial<Profissional> = {}): Profissional => ({
  id, sigla: id, nome: id, tipo: "advogado", recebe_comissao: true, aplica_reserva: true, aplica_fator: true, salario: 0, inss: 0, tarifa: 0,
  salario_no_fechamento: true, percentual_parceiro: 0, grupo_pagamento: null, parcelas_pagamento: 1, ativo: true, ordem: 1, ...extra,
});
const rec = (valor: number, distribuicao: RecebimentoCalculo["distribuicao"], extra: Partial<RecebimentoCalculo> = {}): RecebimentoCalculo => ({
  id: String(valor), cliente: "Cliente", data: "2030-01-05", area: "privado", valor, conta_comissao: true, repasses: [], distribuicao, ...extra,
});
const fatia = (p: string | null, percentual: number, c: string | null = null) => ({ profissional_id: p, caixinha_id: c, percentual });
const calcular = (recebimentos: RecebimentoCalculo[], profissionais: Profissional[], fator = 1, cotas: Parameters<typeof cotasDoMes>[0] = []) =>
  calcularComissoes({ mes: "2030-01-01", parametros: P, fator, recebimentos, profissionais, caixinhas: [{ id: "cx", sigla: "CX", nome: "Caixinha" }], cotas });

describe("comissão", () => {
  it("desconta imposto e reserva antes do percentual", () => {
    // 10.000 × 0,85 × 0,98 × 30%
    expect(calcular([rec(10000, [fatia("A", 0.3)])], [prof("A")]).folhas[0].comissao_direta).toBe(2499);
  });
  it("abate da base o repasse ao parceiro", () => {
    const r = rec(10000, [fatia("A", 0.3)], { repasses: [{ favorecido: "X", valor: 1700, abate_base: true }, { favorecido: "Y", valor: 500, abate_base: false }] });
    expect(calcular([r], [prof("A")]).folhas[0].comissao_direta).toBe(centavos(8300 * 0.85 * 0.98 * 0.3));
  });
  it("respeita quem não tem reserva nem fator", () => {
    const f = calcular([rec(1000, [fatia("N", 0.2)])], [prof("N", { aplica_reserva: false, aplica_fator: false })], 0.5).folhas[0];
    expect(f.comissao_direta).toBe(170);
  });
  it("ignora o recebimento que não gera comissão", () => {
    expect(calcular([rec(1000, [fatia("A", 0.3)], { conta_comissao: false })], [prof("A")]).folhas).toHaveLength(0);
  });
  it("arredonda só no subtotal da pessoa", () => {
    const rs = Array.from({ length: 3 }, (_, i) => rec(10.01 + i / 100, [fatia("A", 0.33)]));
    const exato = rs.reduce((t, r) => t + r.valor * 0.85 * 0.98 * 0.33, 0);
    expect(calcular(rs, [prof("A")]).folhas[0].comissao_direta).toBe(centavos(exato));
  });
});

it("soma ajustes avulsos na folha e no pagamento", () => {
  const ps = [prof("A", { tarifa: 11 })];
  const { folhas } = calcularComissoes({ mes: "2030-01-01", parametros: P, fator: 1, recebimentos: [], profissionais: ps, caixinhas: [], cotas: [], ajustes: [{ profissional_id: "A", descricao: "Fixo combinado", valor: 1000 }] });
  expect(folhas[0].total).toBe(989);
  expect(montarPagamentos(folhas, ps, "2030-02-10", () => "").map((x) => x.valor)).toEqual([989]);
});

describe("caixinha", () => {
  const cotas = [
    { caixinha_id: "cx", profissional_id: "A", percentual: 0.57, vigencia: "2029-01-01" },
    { caixinha_id: "cx", profissional_id: "B", percentual: 0.43, vigencia: "2029-01-01" },
    { caixinha_id: "cx", profissional_id: "A", percentual: 0.5, vigencia: "2030-02-01" },
    { caixinha_id: "cx", profissional_id: "B", percentual: 0.5, vigencia: "2030-02-01" },
  ];
  it("divide o pote pelas cotas vigentes no mês", () => {
    const { folhas, potes } = calcular([rec(1000, [fatia(null, 0.1, "cx")])], [prof("A"), prof("B")], 1, cotas);
    expect(potes[0].total).toBe(83.3);
    expect(folhas.map((f) => f.comissao_caixinha)).toEqual([47.48, 35.82]);
    expect(cotasDoMes(cotas, "cx", "2030-02-01").map((c) => c.percentual)).toEqual([0.5, 0.5]);
  });
  it("avisa quando há dinheiro no pote e as cotas não somam 100%", () => {
    expect(calcular([rec(1000, [fatia(null, 0.1, "cx")])], [prof("A")]).potes[0].sem_cotas).toBe(true);
  });
});

describe("fator do mês", () => {
  it("fica em 1 quando a sobra cobre a distribuição", () => expect(calcularFator(P, 100000, 40000, 0).calculado).toBe(1));
  it("encolhe na proporção da sobra", () => expect(calcularFator(P, 100000, 75000, 0).calculado).toBe(0.5));
  it("nunca fica negativo", () => expect(calcularFator(P, 100000, 150000, 0).calculado).toBe(0));
  it("só soma a parte do parceiro quando a regra manda", () => {
    expect(calcularFator(P, 100000, 70000, 5000).consideradas).toBe(70000);
    expect(calcularFator({ ...P, fator_inclui_parceiro: true }, 100000, 70000, 5000).calculado).toBe(0.5);
  });
  it("aceita mês sem receita", () => expect(calcularFator(P, 0, 1000, 0).calculado).toBe(1));
  it("arredonda o percentual em duas casas", () => expect(percentualDoMes(0.3, 0.5494)).toBe(0.1648));
});

describe("repasse e pagamento", () => {
  it("calcula a indicação depois do imposto", () => {
    expect(valorRepasse({ tipo: "percentual", percentual: 0.2, valor: null, apos_imposto: true }, 10000, 0.15)).toBe(1700);
    expect(valorRepasse({ tipo: "fixo", percentual: null, valor: 3000, apos_imposto: true }, 10000, 0.15)).toBe(3000);
  });
  it("soma a conta conjunta, desconta uma tarifa por parcela e fecha os centavos", () => {
    const ps = [prof("A", { grupo_pagamento: "casal", parcelas_pagamento: 3, tarifa: 11, salario: 5000, inss: 100, tipo: "socio" }), prof("B", { grupo_pagamento: "casal", parcelas_pagamento: 3, tarifa: 11 }), prof("C", { tarifa: 11 })];
    const { folhas } = calcular([rec(50000, [fatia("A", 0.3), { ...fatia("A", 0.02), junto_salario: true }, fatia("B", 0.05), fatia("C", 0.1)])], ps);
    const pg = montarPagamentos(folhas, ps, "2030-02-10", (n) => `2030-0${2 + n}-10`);
    const conjuntas = pg.filter((x) => x.total_parcelas === 3);
    expect(conjuntas.map((x) => x.vencimento)).toEqual(["2030-02-10", "2030-03-10", "2030-04-10"]);
    expect(soma(conjuntas, (x) => x.valor)).toBe(centavos(50000 * 0.833 * 0.35 - 33));
    expect(pg.find((x) => x.categoria === "Pró-labore")!.valor).toBe(4889);
    expect(pg.find((x) => x.descricao.includes("com pró-labore"))!.valor).toBe(833);
    expect(pg.find((x) => x.favorecido === "C")!.valor).toBe(4154);
  });
});
