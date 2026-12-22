import { centavos, soma } from "./formato";

/**
 * Motor de comissões. Funções puras: recebem dados, devolvem números com a memória de cálculo.
 *
 *   base     = (valor − repasses que abatem) × (1 − imposto) × (1 − reserva de caixa)
 *   comissão = base × percentual do contrato × fator do mês
 *
 * O fator é a "regra de três": se a sobra do mês não cobre os 50% destinados à distribuição,
 * todos os percentuais encolhem na mesma proporção.
 */
export type Parametros = {
  imposto: number;
  reserva_caixa: number;
  teto_distribuicao: number;
  fator_automatico: boolean;
  fator_inclui_parceiro: boolean;
};
export type Profissional = {
  id: string;
  sigla: string;
  nome: string;
  tipo: string;
  recebe_comissao: boolean;
  aplica_reserva: boolean;
  aplica_fator: boolean;
  salario: number;
  inss: number;
  tarifa: number;
  salario_no_fechamento: boolean;
  percentual_parceiro: number;
  grupo_pagamento: string | null;
  parcelas_pagamento: number;
  ativo: boolean;
  ordem: number;
};
export type Caixinha = { id: string; sigla: string; nome: string };
export type Cota = { caixinha_id: string; profissional_id: string; percentual: number; vigencia: string };
export type Fatia = { profissional_id: string | null; caixinha_id: string | null; percentual: number; junto_salario?: boolean };
export type RecebimentoCalculo = {
  id: string;
  cliente: string;
  data: string;
  area: string;
  valor: number;
  conta_comissao: boolean;
  /** Veio da planilha antiga, com o percentual já reduzido pelo fator daquele mês. */
  percentual_final?: boolean;
  repasses: { favorecido: string; valor: number; abate_base: boolean }[];
  distribuicao: Fatia[];
};

/** Percentual ajustado pelo fator, com duas casas (16,48%), como sempre foi apresentado à equipe. */
export const percentualDoMes = (percentual: number, fator: number) => Math.round(percentual * fator * 1e4 + 1e-7) / 1e4;

export function calcularFator(p: Parametros, receita: number, despesas: number, despesasParceiro: number) {
  const consideradas = centavos(despesas + (p.fator_inclui_parceiro ? despesasParceiro : 0));
  const sobra = centavos(receita - consideradas);
  const destinado = centavos(receita * p.teto_distribuicao);
  const bruto = destinado > 0 ? sobra / destinado : 1;
  const calculado = Math.min(1, Math.max(0, bruto));
  return { consideradas, sobra, destinado, bruto, calculado, sugerido: p.fator_automatico ? calculado : 1 };
}

/** Calcula o valor do repasse: percentual sobre o valor já sem imposto (ou bruto) ou quantia fixa. */
export function valorRepasse(r: { tipo: string; percentual: number | null; valor: number | null; apos_imposto: boolean }, recebido: number, imposto: number) {
  if (r.tipo === "fixo") return centavos(Number(r.valor ?? 0));
  return centavos(recebido * Number(r.percentual ?? 0) * (r.apos_imposto ? 1 - imposto : 1));
}

/** Cotas que valem no mês: o conjunto completo da vigência mais recente. */
export function cotasDoMes(cotas: Cota[], caixinha: string, mes: string) {
  const validas = cotas.filter((c) => c.caixinha_id === caixinha && c.vigencia <= mes);
  const ultima = validas.reduce((m, c) => (c.vigencia > m ? c.vigencia : m), "");
  return validas.filter((c) => c.vigencia === ultima);
}

export type Ajuste = { profissional_id: string; descricao: string; valor: number };
export type LinhaComissao = {
  recebimento_id: string;
  cliente: string;
  data: string;
  area: string;
  valor: number;
  repasses: number;
  base: number;
  percentual: number;
  percentual_mes: number;
  comissao: number;
  junto_salario: boolean;
};
export type ParteCaixinha = { caixinha_id: string; sigla: string; nome: string; total: number; percentual: number; valor: number };
export type Folha = {
  profissional_id: string;
  sigla: string;
  nome: string;
  tipo: string;
  linhas: LinhaComissao[];
  caixinhas: ParteCaixinha[];
  comissao_direta: number;
  comissao_caixinha: number;
  comissao_com_salario: number;
  salario: number;
  inss: number;
  tarifa: number;
  ajustes: Ajuste[];
  total_ajustes: number;
  total: number;
};
export type PotCaixinha = Caixinha & { linhas: LinhaComissao[]; total: number; cotas: { profissional_id: string; sigla: string; percentual: number; valor: number }[]; sem_cotas: boolean };
export type Pagamento = {
  descricao: string;
  favorecido: string;
  categoria: string;
  valor: number;
  valor_parceiro: number;
  vencimento: string;
  parcela: number | null;
  total_parcelas: number | null;
  profissional_id: string | null;
};

export function calcularComissoes(entrada: {
  mes: string;
  parametros: Parametros;
  fator: number;
  recebimentos: RecebimentoCalculo[];
  profissionais: Profissional[];
  caixinhas: Caixinha[];
  cotas: Cota[];
  ajustes?: Ajuste[];
}) {
  const { mes, parametros: p, fator, recebimentos, profissionais, caixinhas, cotas, ajustes = [] } = entrada;
  const porId = new Map(profissionais.map((x) => [x.id, x]));

  const linha = (r: RecebimentoCalculo, f: Fatia, prof?: Profissional): LinhaComissao => {
    const abatido = r.repasses.reduce((t, x) => t + (x.abate_base ? x.valor : 0), 0);
    const reserva = prof && !prof.aplica_reserva ? 0 : p.reserva_caixa;
    const base = Math.max(0, r.valor - abatido) * (1 - p.imposto) * (1 - reserva);
    const pct = r.percentual_final || (prof && !prof.aplica_fator) ? f.percentual : percentualDoMes(f.percentual, fator);
    return {
      recebimento_id: r.id, cliente: r.cliente, data: r.data, area: r.area, valor: r.valor, repasses: abatido,
      base, percentual: f.percentual, percentual_mes: pct, comissao: base * pct, junto_salario: !!f.junto_salario,
    };
  };

  const contam = recebimentos.filter((r) => r.conta_comissao);
  // O centavo só é arredondado no subtotal de cada pessoa, nunca linha a linha.
  const potes: PotCaixinha[] = caixinhas.map((c) => {
    const linhas = contam.flatMap((r) => r.distribuicao.filter((f) => f.caixinha_id === c.id).map((f) => linha(r, f)));
    const total = linhas.reduce((t, l) => t + l.comissao, 0);
    const partes = cotasDoMes(cotas, c.id, mes).map((k) => ({
      profissional_id: k.profissional_id, sigla: porId.get(k.profissional_id)?.sigla ?? "?", percentual: k.percentual, valor: centavos(total * k.percentual),
    }));
    return { ...c, linhas, total: centavos(total), cotas: partes, sem_cotas: total > 0 && Math.abs(partes.reduce((t, k) => t + k.percentual, 0) - 1) > 1e-6 };
  });

  const folhas: Folha[] = [...profissionais].sort((a, b) => a.ordem - b.ordem || a.nome.localeCompare(b.nome)).flatMap((prof) => {
    const linhas = prof.recebe_comissao
      ? contam.flatMap((r) => r.distribuicao.filter((f) => f.profissional_id === prof.id).map((f) => linha(r, f, prof)))
      : [];
    const partes = potes.flatMap((pote) => pote.cotas.filter((k) => k.profissional_id === prof.id && pote.total > 0)
      .map((k) => ({ caixinha_id: pote.id, sigla: pote.sigla, nome: pote.nome, total: pote.total, percentual: k.percentual, valor: k.valor })));
    const direta = centavos(linhas.reduce((t, l) => t + l.comissao, 0));
    const caixinha = soma(partes, (x) => x.valor);
    const meus = ajustes.filter((a) => a.profissional_id === prof.id);
    const totalAjustes = soma(meus, (a) => a.valor);
    const temSalario = prof.ativo && prof.salario_no_fechamento && prof.salario > 0;
    if (!temSalario && direta + caixinha === 0 && !meus.length) return [];
    const salario = temSalario ? prof.salario : 0;
    const inss = temSalario ? prof.inss : 0;
    return [{
      profissional_id: prof.id, sigla: prof.sigla, nome: prof.nome, tipo: prof.tipo, linhas, caixinhas: partes,
      comissao_direta: direta, comissao_caixinha: caixinha,
      comissao_com_salario: centavos(linhas.reduce((t, l) => t + (l.junto_salario ? l.comissao : 0), 0)),
      salario, inss, tarifa: prof.tarifa, ajustes: meus, total_ajustes: totalAjustes,
      total: centavos(direta + caixinha + totalAjustes + salario - inss - prof.tarifa),
    }];
  });

  return {
    folhas, potes,
    total_comissoes: soma(folhas, (f) => f.comissao_direta + f.comissao_caixinha + f.total_ajustes),
    total_salarios: soma(folhas, (f) => f.salario),
  };
}

/**
 * Transforma as folhas em contas a pagar do dia 10.
 * Quem está num grupo (conta conjunta) recebe a comissão somada, em parcelas; cada TED desconta uma tarifa.
 */
export function montarPagamentos(folhas: Folha[], profissionais: Profissional[], vencimento: string, proximoMes: (n: number) => string): Pagamento[] {
  const pagos: Pagamento[] = [];
  const porId = new Map(profissionais.map((p) => [p.id, p]));
  const categoriaSalario = (tipo: string) =>
    tipo === "socio" ? "Pró-labore" : tipo === "advogado" ? "Salário de advogado" : tipo === "estagiario" ? "Bolsa estágio" : "Salário de funcionário";
  const grupos = new Map<string, Folha[]>();

  for (const f of folhas) {
    const prof = porId.get(f.profissional_id)!;
    const comissao = centavos(f.comissao_direta + f.comissao_caixinha + f.total_ajustes);
    const comSalario = f.salario > 0 ? f.comissao_com_salario : 0;
    if (f.salario > 0) {
      const liquido = centavos(f.salario - f.inss - f.tarifa);
      pagos.push({
        descricao: `${categoriaSalario(f.tipo)} - ${f.nome}`, favorecido: f.nome, categoria: categoriaSalario(f.tipo), valor: liquido,
        valor_parceiro: centavos(liquido * prof.percentual_parceiro), vencimento, parcela: null, total_parcelas: null, profissional_id: f.profissional_id,
      });
    }
    if (prof.grupo_pagamento) {
      if (comSalario > 0) pagos.push({ descricao: `Comissão (com pró-labore) - ${f.nome}`, favorecido: f.nome, categoria: "Comissões", valor: comSalario, valor_parceiro: 0, vencimento, parcela: null, total_parcelas: null, profissional_id: f.profissional_id });
      if (comissao - comSalario > 0) grupos.set(prof.grupo_pagamento, [...(grupos.get(prof.grupo_pagamento) ?? []), f]);
    } else if (comissao > 0) {
      const valor = centavos(comissao - (f.salario > 0 ? 0 : f.tarifa));
      if (valor > 0) pagos.push({ descricao: `Comissões - ${f.nome}`, favorecido: f.nome, categoria: "Comissões", valor, valor_parceiro: 0, vencimento, parcela: null, total_parcelas: null, profissional_id: f.profissional_id });
    }
  }

  for (const fs of grupos.values()) {
    const profs = fs.map((f) => porId.get(f.profissional_id)!);
    const n = Math.max(1, ...profs.map((p) => p.parcelas_pagamento));
    const tarifa = Math.max(...profs.map((p) => p.tarifa));
    const bruto = soma(fs, (f) => f.comissao_direta + f.comissao_caixinha + f.total_ajustes - (f.salario > 0 ? f.comissao_com_salario : 0));
    const liquido = centavos(bruto - n * tarifa);
    if (liquido <= 0) continue;
    const parcela = Math.floor((liquido / n) * 100 + 1e-6) / 100;
    const nomes = fs.map((f) => f.nome).join(" e ");
    for (let i = 1; i <= n; i++) {
      pagos.push({
        descricao: `Comissões - ${nomes}`, favorecido: nomes, categoria: "Comissões",
        valor: i === n ? centavos(liquido - parcela * (n - 1)) : parcela, valor_parceiro: 0,
        vencimento: i === 1 ? vencimento : proximoMes(i - 1), parcela: n > 1 ? i : null, total_parcelas: n > 1 ? n : null, profissional_id: null,
      });
    }
  }
  return pagos;
}
