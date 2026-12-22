"use server";

import { Aviso, c, conferir, executar, ler, z, type Resultado } from "@/lib/acao";
import { montarPagamentos } from "@/lib/calculo";
import { calcularMes, configuracao } from "@/lib/dados";
import { diaNoMes, lerValor, mesAtual, nomeMes, somaMes } from "@/lib/formato";

/** Percentual digitado na tela: "85,5" vira 0,855. Vazio usa o cálculo automático. */
const fatorManual = z.string().optional().transform((t, ctx) => {
  if (!t?.trim()) return null;
  const v = lerValor(t);
  if (!(v >= 0 && v <= 100)) { ctx.addIssue({ code: "custom", message: "O fator precisa ficar entre 0 e 100%." }); return z.NEVER; }
  return v / 100;
});

export async function fecharMes(_: Resultado, form: FormData) {
  return executar("admin", async (db) => {
    const d = ler(z.object({ mes: c.mes, fator: fatorManual, motivo: c.textoOpcional }), form);
    if (d.mes >= mesAtual()) throw new Aviso("Só dá para fechar um mês que já terminou.");
    if (d.fator !== null && !d.motivo) throw new Aviso("Explique por que o fator foi alterado. Fica registrado no fechamento.");
    const [r, cfg] = [await calcularMes(d.mes, d.fator), await configuracao()];
    const semCota = r.potes.find((p) => p.sem_cotas);
    if (semCota) throw new Aviso(`As cotas de ${semCota.nome} não somam 100%. Ajuste em Configurações antes de fechar.`);
    const base = somaMes(d.mes, 1);
    const pagamentos = montarPagamentos(r.folhas, r.profissionais, diaNoMes(base, cfg.dia_pagamento), (n) => diaNoMes(somaMes(base, n), cfg.dia_pagamento));
    conferir(await db.rpc("fechar_mes", {
      p: {
        competencia: d.mes, receita: r.receita, despesas: r.proprias, despesas_parceiro: r.doParceiro, fator_calculado: r.fator.calculado, fator: r.aplicado, motivo_fator: d.motivo, total_comissoes: r.total_comissoes, total_salarios: r.total_salarios,
        detalhe: { folhas: r.folhas, potes: r.potes }, pagamentos,
        folhas: r.folhas.map((f) => ({ profissional_id: f.profissional_id, comissao_direta: f.comissao_direta, comissao_caixinha: f.comissao_caixinha, salario: f.salario, inss: f.inss, tarifa: f.tarifa, ajustes: f.total_ajustes, total: f.total })),
      },
    }));
    return { ok: `${nomeMes(d.mes)} fechado. ${pagamentos.length} pagamentos foram para contas a pagar.`, ir: `/fechamento?mes=${d.mes.slice(0, 7)}` };
  });
}
export async function reabrirMes(_: Resultado, form: FormData) {
  return executar("admin", async (db) => {
    conferir(await db.rpc("reabrir_mes", { p_id: ler(z.object({ id: c.id("fechamento") }), form).id }));
    return "Mês reaberto. Os pagamentos gerados saíram de contas a pagar.";
  });
}
export async function salvarAjuste(_: Resultado, form: FormData) {
  return executar("admin", async (db) => {
    const d = ler(z.object({ mes: c.mes, profissional_id: c.id("pessoa"), descricao: c.texto("motivo"), valor: c.valor("valor"), sentido: z.enum(["soma", "desconta"]) }), form);
    conferir(await db.from("ajustes_folha").insert({ competencia: d.mes, profissional_id: d.profissional_id, descricao: d.descricao, valor: d.sentido === "desconta" ? -d.valor : d.valor }));
    return "Ajuste incluído na folha.";
  });
}
export async function excluirAjuste(_: Resultado, form: FormData) {
  return executar("admin", async (db) => {
    conferir(await db.from("ajustes_folha").delete().eq("id", ler(z.object({ id: c.id("ajuste") }), form).id));
    return "Ajuste retirado.";
  });
}
