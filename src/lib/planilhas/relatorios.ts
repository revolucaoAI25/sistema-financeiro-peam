import "server-only";
import type { Folha as FolhaPagamento, PotCaixinha } from "../calculo";
import { centavos, documento, MESES, soma } from "../formato";
import { AREAS, CLASSIFICACOES, FORMAS, GRUPOS, type Area, type Grupo } from "../rotulos";
import type { Conta, Despesa, Movimento, Nota, Recebimento } from "../tipos";
import { BORDA, cabecalho, dia, gravar, larguras, linha, MOEDA, novo, somaFormula, titulo } from "./base";

const NOME_AREA: Record<Area, string> = { privado: "PRIVADO", publico: "PÚBLICO", eleitoral: "ELEITORAL", consultas: "DILIGÊNCIAS E CONSULTAS ADVOCATÍCIAS", parcerias: "PARCERIAS" };
const mesExtenso = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1].toUpperCase()} ${mes.slice(0, 4)}`;
const pct = (v: number) => `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%`;

/** Mesmo desenho da planilha que a contabilidade já recebe: áreas separadas, nota ou "Recibo". */
export async function planilhaReceita(mes: string, recebimentos: Recebimento[], siglas: Map<string, string>, escritorio: string) {
  const w = novo();
  const f = w.addWorksheet(`PJ-${mes.slice(5, 7)}-${mes.slice(0, 4)}`, { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  larguras(f, [4, 10, 10, 10, 11, 10, 60, 20, 18, 16, 18, 22, 18]);
  const cabec = ["DISTRIBUIÇÃO", "", "", "", "", "CLIENTE", "CPF/CNPJ", "CLASSIFICAÇÃO", "DATA MOVIMENTO EM C/C", "VALOR", "FORMA DE PAGAMENTO", "Nº - NOTA FISCAL"];
  let n = 1;
  const totais: string[] = [];
  for (const area of Object.keys(AREAS) as Area[]) {
    const rs = recebimentos.filter((r) => r.area === area);
    titulo(f, n++, `PLANILHA DE RECEITA - ${mesExtenso(mes)}`, 13, 2);
    titulo(f, n++, `${escritorio.toUpperCase()} - ${NOME_AREA[area]}`, 13, 2);
    cabecalho(f, n, cabec, 2);
    f.mergeCells(n, 2, n, 6);
    const inicio = ++n;
    for (const r of rs) {
      const dist = r.recebimento_distribuicao.map((d) => `${siglas.get(d.profissional_id ?? d.caixinha_id ?? "") ?? "?"} ${pct(d.percentual)}`);
      const cinco = dist.length > 5 ? [...dist.slice(0, 4), dist.slice(4).join(" - ")] : [...dist, ...Array(5 - dist.length).fill("")];
      linha(f, n++, [...cinco, r.clientes.nome + (r.observacao ? ` (${r.observacao})` : ""), documento(r.clientes.documento), CLASSIFICACOES[r.classificacao as "honorarios"], dia(r.data), r.valor, FORMAS[r.forma as "pix"], r.conta_receita ? (r.notas?.numero ?? (r.recibo ? "Recibo" : "A emitir")) : "Não contabilizar"], 2, { 8: "dd/mm/yyyy", 9: MOEDA });
      f.getCell(n - 1, 7).alignment = { wrapText: true, vertical: "middle" };
    }
    if (!rs.length) linha(f, n++, ["", "", "", "", "", "Sem recebimentos", "", "", "", 0, "", ""], 2, { 9: MOEDA });
    const total = soma(rs.filter((r) => r.conta_receita), (r) => r.valor);
    const c = f.getCell(n, 11);
    c.value = { formula: `SUMIF(M${inicio}:M${n - 1},"<>Não contabilizar",K${inicio}:K${n - 1})`, result: total };
    c.numFmt = MOEDA; c.font = { bold: true }; c.border = BORDA;
    totais.push(`K${n}`);
    n += 3;
  }
  f.getCell(n, 8).value = "RECEITA TOTAL"; f.getCell(n, 8).font = { bold: true };
  const t = f.getCell(n, 11);
  t.value = { formula: totais.join("+"), result: soma(recebimentos.filter((r) => r.conta_receita), (r) => r.valor) };
  t.numFmt = MOEDA; t.font = { bold: true }; t.border = BORDA; t.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFF00" } };
  return gravar(w);
}

/** Espelho da conta no desenho do Microsoft Money. */
export async function planilhaEspelho(conta: Conta, de: string, ate: string, abertura: number, movimentos: Movimento[]) {
  const w = novo();
  const f = w.addWorksheet("Transações da conta");
  larguras(f, [8, 13, 46, 6, 52, 34, 16, 18]);
  f.getCell("A1").value = "Transações da conta"; f.getCell("A1").font = { bold: true, size: 13 };
  f.getCell("A2").value = [conta.banco, [conta.agencia, conta.numero].filter(Boolean).join("/")].filter(Boolean).join(" ") || conta.nome;
  f.getCell("A3").value = `${de.split("-").reverse().join("/")} a ${ate.split("-").reverse().join("/")}`;
  cabecalho(f, 5, ["Núm.", "Data", "Favorecido", "C", "Memo", "Categoria", "Montante", "Movimentação do saldo"]);
  const fmt = { 1: "dd/mm/yyyy", 6: MOEDA, 7: MOEDA };
  linha(f, 6, ["", dia(de), "Saldo inicial", "", "", "", "", abertura], 1, fmt);
  let saldo = abertura;
  movimentos.forEach((m, i) => {
    saldo = centavos(saldo + m.valor);
    linha(f, 7 + i, [i + 1, dia(m.data), m.favorecido ?? "", m.extrato_linha_id ? "C" : "", m.descricao, m.categoria, m.valor, { formula: `H${6 + i}+G${7 + i}`, result: saldo }], 1, fmt);
  });
  const n = 7 + movimentos.length;
  linha(f, n, ["", "", "Total do período", "", "", "", movimentos.length ? somaFormula(`G7:G${n - 1}`, soma(movimentos, (m) => m.valor)) : 0, saldo], 1, fmt, true);
  f.views = [{ state: "frozen", ySplit: 5 }];
  return gravar(w);
}

/** Uma aba para o escritório (parte própria) e outra com a parte do parceiro. */
export async function planilhaDespesas(mes: string, despesas: Despesa[], escritorio: string, parceiro: string) {
  const w = novo();
  const pagas = despesas.filter((d) => d.pago_em && d.categorias.grupo !== "repasses");
  const aba = (nome: string, cabec: string, ds: Despesa[], valor: (d: Despesa) => number) => {
    const f = w.addWorksheet(nome.slice(0, 31).replace(/[*?:\\/[\]]/g, " "));
    larguras(f, [13, 70, 34, 16]);
    titulo(f, 1, cabec, 4);
    let n = 3;
    const totais: [string, number, string][] = [];
    (Object.keys(GRUPOS) as Grupo[]).filter((g) => g !== "repasses").forEach((g, i) => {
      const gs = ds.filter((d) => d.categorias.grupo === g);
      f.getCell(n, 1).value = `${i + 1} - ${GRUPOS[g].toUpperCase()}`; f.getCell(n++, 1).font = { bold: true };
      cabecalho(f, n++, ["Data", "Descrição", "Categoria", "Valor"]);
      const ini = n;
      gs.forEach((d) => linha(f, n++, [dia(d.pago_em), d.descricao + (d.total_parcelas ? ` ${d.parcela}/${d.total_parcelas}` : ""), d.categorias.nome, valor(d)], 1, { 0: "dd/mm/yyyy", 3: MOEDA }));
      const t = soma(gs, valor);
      linha(f, n, ["", "TOTAL", "", gs.length ? somaFormula(`D${ini}:D${n - 1}`, t) : 0], 1, { 3: MOEDA }, true);
      totais.push([GRUPOS[g].toUpperCase(), t, `D${n}`]);
      n += 2;
    });
    f.getCell(n++, 2).value = "RESUMO";
    const ini = n;
    totais.forEach(([t, v, celula]) => linha(f, n++, ["", t, "", { formula: celula, result: v }], 1, { 3: MOEDA }));
    linha(f, n, ["", "TOTAL", "", somaFormula(`D${ini}:D${n - 1}`, soma(ds, valor))], 1, { 3: MOEDA }, true);
  };
  aba("Despesas", `RELATÓRIO DE DESPESAS ${escritorio.toUpperCase()} - ${mesExtenso(mes)}`, pagas.filter((d) => d.valor - d.valor_parceiro > 0), (d) => centavos(d.valor - d.valor_parceiro));
  if (pagas.some((d) => d.valor_parceiro > 0)) aba(parceiro, `DESPESAS DIVIDIDAS - PARTE DE ${parceiro.toUpperCase()} - ${mesExtenso(mes)}`, pagas.filter((d) => d.valor_parceiro > 0), (d) => d.valor_parceiro);
  return gravar(w);
}

/** Resumo da folha e uma aba por pessoa com a memória de cálculo, na ordem de colunas que a equipe conhece. */
export async function planilhaComissoes(mes: string, folhas: FolhaPagamento[], potes: PotCaixinha[], p: { imposto: number; reserva_caixa: number }, fator: number, provisorio: boolean) {
  const w = novo();
  const r = w.addWorksheet("Salários e comissões");
  larguras(r, [34, 16, 16, 16, 14, 14, 14, 16]);
  titulo(r, 1, `SALÁRIOS E COMISSÕES - RECEBIMENTOS EM ${mesExtenso(mes)}${provisorio ? " (PRÉVIA, MÊS EM ABERTO)" : ""}`, 8);
  r.getCell(2, 1).value = `Percentuais do mês multiplicados por ${fator.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}`;
  cabecalho(r, 4, ["Nome", "Comissões", "Caixinhas", "Ajustes", "Salário", "INSS", "Tarifa", "Total"]);
  const m = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((i) => [i, MOEDA]));
  folhas.forEach((f, i) => linha(r, 5 + i, [f.nome, f.comissao_direta, f.comissao_caixinha, f.total_ajustes, f.salario, -f.inss, -f.tarifa, { formula: `SUM(B${5 + i}:G${5 + i})`, result: f.total }], 1, m));
  const n = 5 + folhas.length;
  if (folhas.length) linha(r, n, ["TOTAL", ...(["comissao_direta", "comissao_caixinha", "total_ajustes", "salario", "inss", "tarifa", "total"] as const).map((k, i) => { const c = "BCDEFGH"[i]; const s = soma(folhas, (f) => f[k]); return somaFormula(`${c}5:${c}${n - 1}`, k === "inss" || k === "tarifa" ? -s : s); })], 1, m, true);

  const usados = new Set<string>(["Salários e comissões"]);
  const abaDe = (nome: string) => { let x = nome.replace(/[*?:\\/[\]]/g, " ").slice(0, 28); while (usados.has(x)) x += "+"; usados.add(x); return w.addWorksheet(x, { pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } }); };
  const cab = ["CLIENTE", "HONORÁRIOS", "REPASSES", "IMPOSTO", "VR. IMPOSTO", "VR. HONORÁRIOS", "RESERVA", "VR. RESERVA", "BASE", "%", "COMISSÃO"];
  const fmt = { 1: MOEDA, 2: MOEDA, 3: "0%", 4: MOEDA, 5: MOEDA, 6: "0%", 7: MOEDA, 8: MOEDA, 9: "0.00%", 10: MOEDA };
  const linhas = (f: ReturnType<typeof abaDe>, ls: FolhaPagamento["linhas"], ini: number) => ls.forEach((l, i) => {
    const x = ini + i, liquido = (l.valor - l.repasses) * (1 - p.imposto), reserva = liquido > 0 ? Math.round((1 - l.base / liquido) * 1e6) / 1e6 : 0;
    linha(f, x, [l.cliente, l.valor, l.repasses || null, p.imposto, { formula: `(B${x}-C${x})*D${x}`, result: (l.valor - l.repasses) * p.imposto }, { formula: `B${x}-C${x}-E${x}`, result: liquido }, reserva, { formula: `F${x}*G${x}`, result: liquido * reserva }, { formula: `F${x}-H${x}`, result: l.base }, l.percentual_mes, { formula: `I${x}*J${x}`, result: l.comissao }], 1, fmt);
  });
  const larg = [56, 14, 13, 10, 14, 16, 10, 13, 14, 9, 14];
  for (const pote of potes.filter((x) => x.linhas.length)) {
    const f = abaDe(pote.nome); larguras(f, larg); titulo(f, 1, `${pote.nome.toUpperCase()} - ${mesExtenso(mes)}`, 11); cabecalho(f, 3, cab); linhas(f, pote.linhas, 4);
    let x = 4 + pote.linhas.length;
    linha(f, x, ["TOTAL", ...Array(9).fill(""), somaFormula(`K4:K${x - 1}`, pote.total)], 1, { 10: MOEDA }, true);
    const total = `K${x}`; x += 2;
    pote.cotas.forEach((c) => linha(f, x++, [folhas.find((y) => y.profissional_id === c.profissional_id)?.nome ?? c.sigla, c.percentual, { formula: `ROUND(${total}*B${x - 1},2)`, result: c.valor }], 1, { 1: "0%", 2: MOEDA }));
  }
  for (const fo of folhas) {
    const f = abaDe(fo.nome); larguras(f, larg); titulo(f, 1, `${fo.nome.toUpperCase()} - RECEBIMENTOS DE ${mesExtenso(mes)}`, 11); cabecalho(f, 3, cab); linhas(f, fo.linhas, 4);
    let x = 4 + fo.linhas.length; const ini = 4;
    const extra = (t: string, v: number) => linha(f, x++, [t, ...Array(9).fill(""), v], 1, { 10: MOEDA });
    fo.caixinhas.forEach((c) => extra(`${c.nome} (${pct(c.percentual)} de ${c.total.toLocaleString("pt-BR", { minimumFractionDigits: 2 })})`, c.valor));
    fo.ajustes.forEach((a) => extra(a.descricao, a.valor));
    const sub = centavos(fo.comissao_direta + fo.comissao_caixinha + fo.total_ajustes);
    if (x > ini) linha(f, x, ["SUBTOTAL", ...Array(9).fill(""), { formula: `ROUND(SUM(K${ini}:K${x - 1}),2)`, result: sub }], 1, { 10: MOEDA }, true); else linha(f, x, ["SUBTOTAL", ...Array(9).fill(""), 0], 1, { 10: MOEDA }, true);
    const s = x++; if (fo.salario) extra("Remuneração / salário", fo.salario); if (fo.inss) extra("INSS", -fo.inss); if (fo.tarifa) extra("Tarifa bancária", -fo.tarifa);
    linha(f, x, ["TOTAL", ...Array(9).fill(""), somaFormula(`K${s}:K${x - 1}`, fo.total)], 1, { 10: MOEDA }, true);
  }
  return gravar(w);
}

export async function planilhaNotasAbertas(notas: Nota[], hoje: string) {
  const w = novo(); const f = w.addWorksheet("Notas em aberto");
  larguras(f, [12, 13, 56, 22, 44, 16, 16, 16, 10]);
  titulo(f, 1, `NOTAS FISCAIS EM ABERTO EM ${hoje.split("-").reverse().join("/")}`, 9);
  cabecalho(f, 3, ["Nota", "Emissão", "Cliente", "CPF/CNPJ", "Referente a", "Valor", "Recebido", "Em aberto", "Dias"]);
  const fmt = { 1: "dd/mm/yyyy", 5: MOEDA, 6: MOEDA, 7: MOEDA };
  notas.forEach((n, i) => linha(f, 4 + i, [n.numero, dia(n.emissao), n.cliente, documento(n.documento), n.referencia ?? "", n.valor, n.recebido, centavos(n.valor - n.recebido), n.dias], 1, fmt));
  const u = 4 + notas.length;
  if (notas.length) linha(f, u, ["TOTAL", "", "", "", "", somaFormula(`F4:F${u - 1}`, soma(notas, (n) => n.valor)), somaFormula(`G4:G${u - 1}`, soma(notas, (n) => n.recebido)), somaFormula(`H4:H${u - 1}`, soma(notas, (n) => n.valor - n.recebido)), ""], 1, fmt, true);
  return gravar(w);
}
