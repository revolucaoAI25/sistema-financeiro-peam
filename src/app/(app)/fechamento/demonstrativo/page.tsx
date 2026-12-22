import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Imprimir } from "@/componentes/interativo";
import { Cabecalho, Cartao } from "@/componentes/ui";
import { calcularMes, configuracao, fechamentoDe } from "@/lib/dados";
import { dataCurta, lerMes, lerValor, nomeMes, porcento, reais, somaMes } from "@/lib/formato";

export const metadata: Metadata = { title: "Demonstrativo" };

export default async function Pagina({ searchParams }: PageProps<"/fechamento/demonstrativo">) {
  const p = await searchParams;
  const mes = lerMes(p.mes);
  const fechado = await fechamentoDe(mes);
  const digitado = typeof p.fator === "string" ? lerValor(p.fator) : NaN;
  const calculo = await calcularMes(mes, fechado?.fator ?? (digitado >= 0 && digitado <= 100 ? digitado / 100 : null));
  const cfg = await configuracao();
  const f = (fechado?.detalhe.folhas ?? calculo.folhas).find((x) => x.profissional_id === p.pessoa);
  if (!f) notFound();
  const extra = (t: string, v: number, forte = false) => <tr key={t} className={forte ? "font-semibold" : ""}><td colSpan={7}>{t}</td><td className="num">{reais(v)}</td></tr>;
  return (
    <>
      <Cabecalho titulo={f.nome} voltar={{ href: `/fechamento?mes=${mes.slice(0, 7)}`, texto: "Fechamento" }} descricao={<>Demonstrativo dos recebimentos de {nomeMes(mes).toLowerCase()}, pago em {nomeMes(somaMes(mes, 1)).toLowerCase()}. {!fechado && "Prévia: o mês ainda não foi fechado."}<span className="hidden print:block">{cfg.escritorio_nome}</span></>}><Imprimir /></Cabecalho>
      <Cartao semMargem>
        <table className="tabela">
          <thead><tr><th>Data</th><th>Cliente</th><th className="num">Recebido</th><th className="num">Repasses</th><th className="num">Base</th><th className="num">% contrato</th><th className="num">% do mês</th><th className="num">Comissão</th></tr></thead>
          <tbody>
            {f.linhas.map((l) => <tr key={l.recebimento_id}><td className="tabular-nums">{dataCurta(l.data)}</td><td>{l.cliente}</td><td className="num">{reais(l.valor)}</td><td className="num">{l.repasses ? `−${reais(l.repasses)}` : "—"}</td><td className="num">{reais(l.base)}</td><td className="num">{porcento(l.percentual)}</td><td className="num">{porcento(l.percentual_mes)}</td><td className="num">{reais(l.comissao)}</td></tr>)}
            {f.caixinhas.map((x) => extra(`${x.nome}: ${porcento(x.percentual)} de ${reais(x.total)}`, x.valor))}
            {f.ajustes.map((a) => extra(a.descricao, a.valor))}
            {extra("Subtotal de comissões", f.comissao_direta + f.comissao_caixinha + f.total_ajustes, true)}
            {f.salario > 0 && extra(f.tipo === "socio" ? "Pró-labore" : "Salário", f.salario)}
            {f.inss > 0 && extra("INSS", -f.inss)}
            {f.tarifa > 0 && extra("Tarifa bancária", -f.tarifa)}
          </tbody>
          <tfoot><tr><td colSpan={7}>Total a receber</td><td className="num">{reais(f.total)}</td></tr></tfoot>
        </table>
      </Cartao>
      <p className="mt-4 text-sm text-texto">Base = valor recebido menos repasses, menos {porcento(calculo.parametros.imposto)} de imposto e {porcento(calculo.parametros.reserva_caixa)} de reserva de caixa. O percentual do mês é o do contrato multiplicado pelo fator de {porcento(fechado?.fator ?? calculo.aplicado)}.</p>
    </>
  );
}
