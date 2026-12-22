import type { Metadata } from "next";
import Link from "next/link";
import { BotaoAcao, Dialogo, Formulario, SeletorMes } from "@/componentes/interativo";
import { Alerta, BotaoLink, Cabecalho, Campo, Cartao, estiloBotao, Etiqueta, Moeda, Selecao, Texto, Vazio } from "@/componentes/ui";
import { montarPagamentos } from "@/lib/calculo";
import { calcularMes, configuracao, fechamentoDe } from "@/lib/dados";
import { dataCurta, dataHora, decimal, diaNoMes, fimDoMes, lerMes, lerValor, mesAtual, nomeMes, porcento, reais, soma, somaMes } from "@/lib/formato";
import { exigirUsuario } from "@/lib/sessao";
import { banco } from "@/lib/supabase/servidor";
import { excluirAjuste, fecharMes, reabrirMes, salvarAjuste } from "./acoes";

export const metadata: Metadata = { title: "Comissões e fechamento" };

export default async function Pagina({ searchParams }: PageProps<"/fechamento">) {
  const p = await searchParams;
  const mes = lerMes(p.mes, somaMes(mesAtual(), -1));
  const chave = mes.slice(0, 7);
  const digitado = typeof p.fator === "string" ? lerValor(p.fator) : NaN;
  const [u, db, fechado, cfg] = [await exigirUsuario(), await banco(), await fechamentoDe(mes), await configuracao()];
  const manual = !fechado && digitado >= 0 && digitado <= 100 ? digitado / 100 : null;
  const [r, soltas] = await Promise.all([calcularMes(mes, fechado?.fator ?? manual), db.from("extrato_linhas").select("id, movimentos(id)").eq("ignorado", false).gte("data", mes).lte("data", fimDoMes(mes)).limit(1000)]);
  const folhas = fechado?.detalhe.folhas ?? r.folhas;
  const potes = fechado?.detalhe.potes ?? r.potes;
  const base = somaMes(mes, 1);
  const pagamentos = fechado ? [] : montarPagamentos(r.folhas, r.profissionais, diaNoMes(base, cfg.dia_pagamento), (n) => diaNoMes(somaMes(base, n), cfg.dia_pagamento));
  const semDistribuicao = r.recebimentos.filter((x) => x.conta_comissao && !x.recebimento_distribuicao.length);
  const aConciliar = (soltas.data ?? []).filter((l) => !(l.movimentos as unknown[]).length).length;
  const avisos = fechado ? [] : [
    mes >= mesAtual() && { texto: "O mês ainda não terminou. Os valores abaixo são uma prévia.", href: "" },
    r.abertas.length > 0 && { texto: `${r.abertas.length} despesas do mês ainda não foram marcadas como pagas (${reais(soma(r.abertas, (d) => d.valor))}). Elas não entram na conta.`, href: `/pagar?aba=mes&mes=${chave}` },
    aConciliar > 0 && { texto: `${aConciliar} linhas do extrato sem conciliar.`, href: `/conciliacao?mes=${chave}` },
    semDistribuicao.length > 0 && { texto: `${semDistribuicao.length} recebimentos sem distribuição: ${semDistribuicao.slice(0, 3).map((x) => x.clientes.nome).join(", ")}${semDistribuicao.length > 3 ? " e outros" : ""}.`, href: `/receita?mes=${chave}` },
    ...potes.filter((x) => x.sem_cotas).map((x) => ({ texto: `As cotas de ${x.nome} não somam 100%.`, href: "/configuracoes?aba=caixinhas" })),
    r.recebimentos.length > 0 && !r.pagas.length && { texto: "Nenhuma despesa paga foi lançada neste mês. Sem elas o fator fica em 100%.", href: `/pagar?mes=${chave}` },
  ].filter((x): x is { texto: string; href: string } => !!x);
  const admin = u.papel === "admin";
  const f = r.fator;
  const dl = "flex justify-between gap-4 py-1.5";
  const consideradas = fechado ? fechado.despesas + (r.parametros.fator_inclui_parceiro ? fechado.despesas_parceiro : 0) : f.consideradas;
  const receita = fechado?.receita ?? r.receita, aplicado = fechado?.fator ?? r.aplicado, calculado = fechado?.fator_calculado ?? f.calculado;
  return (
    <>
      <Cabecalho titulo="Comissões e fechamento" descricao={fechado ? `${nomeMes(mes)} foi fechado em ${dataHora(fechado.fechado_em)}. Recebimentos e despesas pagas do mês estão travados.` : `Calculado com os recebimentos de ${nomeMes(mes).toLowerCase()}. Atualiza sozinho até o mês ser fechado.`}>
        <SeletorMes mes={mes} />
        <BotaoLink href={`/api/planilhas/comissoes?mes=${chave}`} prefetch={false}>Baixar Excel</BotaoLink>
        {admin && (fechado
          ? <BotaoAcao acao={reabrirMes} dados={{ id: fechado.id }} pequeno={false} confirmar="Reabrir o mês? Os pagamentos gerados e ainda não pagos serão apagados e o cálculo volta a mudar com novos lançamentos.">Reabrir mês</BotaoAcao>
          : <Dialogo botao="Fechar mês" titulo={`Fechar ${nomeMes(mes).toLowerCase()}`} estilo="primario">
              <Formulario acao={fecharMes} enviar="Fechar mês">
                <input type="hidden" name="mes" value={chave} />
                {manual !== null && <input type="hidden" name="fator" value={decimal(manual * 100)} />}
                <p className="text-sm">Vão para contas a pagar <strong>{pagamentos.length} pagamentos</strong>, somando <strong className="tabular-nums">{reais(soma(pagamentos, (x) => x.valor))}</strong>. Depois disso, recebimentos e despesas pagas do mês ficam travados. Dá para reabrir enquanto nada foi pago.</p>
                {avisos.length > 0 && <div className="mt-3"><Alerta><ul className="list-disc space-y-1 pl-4">{avisos.map((a) => <li key={a.texto}>{a.texto}</li>)}</ul></Alerta></div>}
                {manual !== null && <Campo rotulo={`Por que usar ${porcento(manual)} em vez de ${porcento(f.sugerido)}?`} className="mt-4"><Texto name="motivo" required /></Campo>}
              </Formulario>
            </Dialogo>)}
      </Cabecalho>
      {avisos.length > 0 && <div className="mb-5"><Alerta><ul className="space-y-1">{avisos.map((a) => <li key={a.texto}>{a.texto} {a.href && <Link href={a.href} className="font-medium underline underline-offset-2">Conferir</Link>}</li>)}</ul></Alerta></div>}

      <div className="grid items-start gap-5 xl:grid-cols-[19rem_1fr]">
        <Cartao titulo="Fator do mês">
          <dl className="text-sm [&_dd]:tabular-nums">
            <div className={dl}><dt>Receita do mês</dt><dd>{reais(receita)}</dd></div>
            <div className={dl}><dt>Despesas pagas{r.parametros.fator_inclui_parceiro && <span className="block text-xs text-apagado">com a parte de {cfg.parceiro_nome}</span>}</dt><dd>−{reais(consideradas)}</dd></div>
            <div className={`${dl} border-t border-linha font-medium`}><dt>Sobra</dt><dd>{reais(receita - consideradas)}</dd></div>
            <div className={dl}><dt>Destinado à equipe ({porcento(r.parametros.teto_distribuicao)} da receita)</dt><dd>{reais(f.destinado)}</dd></div>
            <div className={`${dl} border-t border-linha`}><dt>Sobra ÷ destinado</dt><dd>{porcento(calculado)}</dd></div>
          </dl>
          <div className="mt-3 rounded-md bg-verde-claro px-3.5 py-3 text-verde"><p className="text-sm">Todos recebem</p><p className="text-2xl font-semibold tabular-nums">{porcento(aplicado)}</p><p className="text-sm">do percentual de contrato{aplicado < 1 && `. Exemplo: 30% vira ${porcento(Math.round(0.3 * aplicado * 1e4) / 1e4)}`}</p></div>
          {fechado?.motivo_fator && <p className="mt-3 text-sm text-texto">Alterado à mão: {fechado.motivo_fator}</p>}
          {!fechado && !r.parametros.fator_automatico && <p className="mt-3 text-sm text-texto">A redução automática está desligada nas regras deste mês.</p>}
          {!fechado && admin && (
            <form className="mt-4 flex items-end gap-2 border-t border-linha pt-4"><input type="hidden" name="mes" value={chave} /><Campo rotulo="Simular outro fator (%)" className="flex-1"><Moeda name="fator" placeholder={decimal(f.sugerido * 100)} defaultValue={manual !== null ? decimal(manual * 100) : ""} /></Campo><button className={estiloBotao()}>Aplicar</button></form>
          )}
          {manual !== null && <Link className="elo mt-2 inline-block text-sm" href={`?mes=${chave}`}>Voltar ao cálculo automático</Link>}
        </Cartao>

        <div className="min-w-0 space-y-5">
          <Cartao titulo={<>Folha {fechado ? <Etiqueta tom="ok">Fechada</Etiqueta> : <Etiqueta tom="aviso">Prévia</Etiqueta>}</>} semMargem>
            {folhas.length ? (
              <table className="tabela [&_td]:px-3 [&_th]:px-3">
                <thead><tr><th>Nome</th><th className="num">Comissões</th><th className="num">Caixinhas</th><th className="num">Ajustes</th><th className="num">Salário</th><th className="num">INSS e tarifa</th><th className="num">Total</th></tr></thead>
                <tbody>{folhas.map((x) => (
                  <tr key={x.profissional_id}><td className="whitespace-nowrap"><Link className="elo" href={`/fechamento/demonstrativo?mes=${chave}&pessoa=${x.profissional_id}${manual !== null ? `&fator=${p.fator}` : ""}`}>{x.nome}</Link><span className="block text-xs whitespace-nowrap text-apagado">{x.sigla} · {x.linhas.length} {x.linhas.length === 1 ? "recebimento" : "recebimentos"}</span></td>
                    <td className="num">{x.comissao_direta ? decimal(x.comissao_direta) : "—"}</td><td className="num">{x.comissao_caixinha ? decimal(x.comissao_caixinha) : "—"}</td><td className="num">{x.total_ajustes ? decimal(x.total_ajustes) : "—"}</td><td className="num">{x.salario ? decimal(x.salario) : "—"}</td><td className="num">{x.inss + x.tarifa ? `−${decimal(x.inss + x.tarifa)}` : "—"}</td><td className="num font-semibold">{decimal(x.total)}</td></tr>
                ))}</tbody>
                <tfoot><tr><td>Total</td><td className="num">{decimal(soma(folhas, (x) => x.comissao_direta))}</td><td className="num">{decimal(soma(folhas, (x) => x.comissao_caixinha))}</td><td className="num">{decimal(soma(folhas, (x) => x.total_ajustes))}</td><td className="num">{decimal(soma(folhas, (x) => x.salario))}</td><td className="num">−{decimal(soma(folhas, (x) => x.inss + x.tarifa))}</td><td className="num">{decimal(soma(folhas, (x) => x.total))}</td></tr></tfoot>
              </table>
            ) : <Vazio>Nada a distribuir neste mês. Confira se os recebimentos têm distribuição e se a equipe está cadastrada.</Vazio>}
          </Cartao>
          {potes.some((x) => x.total > 0) && <div className="grid gap-5 md:grid-cols-2">{potes.filter((x) => x.total > 0).map((x) => (
            <Cartao key={x.id} titulo={x.nome} acoes={<strong className="text-sm tabular-nums">{reais(x.total)}</strong>}>
              <dl className="text-sm [&_dd]:tabular-nums">{x.cotas.map((k) => <div key={k.profissional_id} className={dl}><dt>{k.sigla} · {porcento(k.percentual)}</dt><dd>{reais(k.valor)}</dd></div>)}</dl>
              <details className="mt-2 text-sm"><summary className="text-texto">De onde veio ({x.linhas.length})</summary><ul className="mt-2 space-y-1">{x.linhas.map((l) => <li key={l.recebimento_id} className="flex justify-between gap-3"><span className="truncate">{l.cliente} · {porcento(l.percentual_mes)}</span><span className="tabular-nums">{reais(l.comissao)}</span></li>)}</ul></details>
            </Cartao>
          ))}</div>}
          {(r.ajustes.length > 0 || (admin && !fechado)) && (
            <Cartao titulo="Ajustes da folha" semMargem acoes={admin && !fechado && (
              <Dialogo botao="Incluir ajuste" titulo="Ajuste na folha" pequeno><Formulario acao={salvarAjuste}><input type="hidden" name="mes" value={chave} />
                <div className="grid gap-4 sm:grid-cols-2"><Campo rotulo="Pessoa"><Selecao name="profissional_id" required vazio="Escolha" opcoes={r.profissionais.filter((x) => x.ativo).map((x) => ({ valor: x.id, texto: x.nome }))} /></Campo><Campo rotulo="Soma ou desconta"><Selecao name="sentido" opcoes={{ soma: "Soma", desconta: "Desconta" }} /></Campo><Campo rotulo="Valor"><Moeda name="valor" required /></Campo><Campo rotulo="Motivo"><Texto name="descricao" required /></Campo></div>
              </Formulario></Dialogo>)}>
              {r.ajustes.length ? <table className="tabela"><tbody>{r.ajustes.map((a) => <tr key={a.id}><td className="font-medium">{r.profissionais.find((x) => x.id === a.profissional_id)?.nome}</td><td className="text-texto">{a.descricao}</td><td className="num">{reais(a.valor)}</td><td className="num">{admin && !fechado && <BotaoAcao acao={excluirAjuste} dados={{ id: a.id }} estilo="discreto">Tirar</BotaoAcao>}</td></tr>)}</tbody></table> : <p className="px-4 py-3 text-sm text-texto">Valores fixos combinados, prêmios ou descontos que não vêm de um recebimento.</p>}
            </Cartao>
          )}
          {pagamentos.length > 0 && (
            <Cartao titulo="Pagamentos que serão criados" semMargem>
              <table className="tabela"><thead><tr><th>Vencimento</th><th>Pagamento</th><th className="num">Valor</th></tr></thead><tbody>{pagamentos.map((x, i) => <tr key={i}><td className="tabular-nums">{dataCurta(x.vencimento)}</td><td>{x.descricao}{x.total_parcelas && ` (${x.parcela}/${x.total_parcelas})`}{x.valor_parceiro > 0 && <span className="block text-xs text-apagado">{cfg.parceiro_nome} reembolsa {reais(x.valor_parceiro)}</span>}</td><td className="num">{reais(x.valor)}</td></tr>)}</tbody><tfoot><tr><td colSpan={2}>Total</td><td className="num">{reais(soma(pagamentos, (x) => x.valor))}</td></tr></tfoot></table>
              {pagamentos.some((x) => (x.total_parcelas ?? 1) > 1) && <p className="border-t border-linha px-4 py-3 text-[13px] text-texto">A tarifa bancária é descontada em cada parcela, por isso a soma pode ficar um pouco menor que o total da folha.</p>}
            </Cartao>
          )}
        </div>
      </div>
    </>
  );
}
