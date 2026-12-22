import clsx from "clsx";
import type { Metadata } from "next";
import { GraficoMeses } from "@/componentes/grafico";
import { Imprimir } from "@/componentes/interativo";
import { Abas, BotaoLink, Cabecalho, Cartao, Numero } from "@/componentes/ui";
import { centavos, decimal, mesAtual, mesCurto, reais, soma } from "@/lib/formato";
import { resultados } from "@/lib/resultado";
import { AREAS, GRUPOS, type Area, type Grupo } from "@/lib/rotulos";

export const metadata: Metadata = { title: "Resultado" };

export default async function Pagina({ searchParams }: PageProps<"/resultado">) {
  const p = await searchParams;
  const ano = /^20\d\d$/.test(String(p.ano)) ? Number(p.ano) : Number(mesAtual().slice(0, 4));
  const caixa = p.visao === "mesmo-mes";
  const comAnterior = await resultados(`${ano - 1}-12-01`, `${ano}-12-01`);
  const meses = comAnterior.slice(1);
  // Visão do escritório: a receita de um mês paga as despesas do mês seguinte.
  const receitaDe = (i: number) => (caixa ? meses[i] : comAnterior[i]);
  const saldo = (i: number) => centavos(receitaDe(i).receita - meses[i].despesas);
  // Os totais do topo só contam meses encerrados; o mês corrente está pela metade.
  const comMovimento = meses.map((m, i) => ({ m, i })).filter(({ m, i }) => m.mes < mesAtual() && (m.despesas > 0 || receitaDe(i).receita > 0));
  const tReceita = soma(comMovimento, ({ i }) => receitaDe(i).receita), tDespesa = soma(comMovimento, ({ m }) => m.despesas);
  const cel = (v: number | undefined) => (v ? decimal(v) : <span className="text-apagado">—</span>);
  const linha = (t: string, f: (i: number) => number | undefined, forte = false) => (
    <tr key={t} className={forte ? "font-semibold" : ""}><td className={clsx("sticky left-0 bg-papel", !forte && "pl-7 text-texto")}>{t}</td>{meses.map((_, i) => <td key={i} className="num">{cel(f(i))}</td>)}<td className="num font-semibold">{cel(soma(meses.map((_, i) => f(i) ?? 0), (x) => x))}</td></tr>
  );
  const areas = (Object.keys(AREAS) as Area[]).filter((a) => comAnterior.some((m) => m.areas[a]));
  const grupos = (Object.keys(GRUPOS) as Grupo[]).filter((g) => meses.some((m) => m.grupos[g]));
  return (
    <>
      <Cabecalho titulo={`Resultado de ${ano}`} descricao={caixa ? "Receita e despesas do mesmo mês, pelo dia em que o dinheiro entrou ou saiu." : "A receita de um mês paga as despesas do mês seguinte, como no consolidado do escritório."}>
        <BotaoLink href={`?ano=${ano - 1}${caixa ? "&visao=mesmo-mes" : ""}`}>{ano - 1}</BotaoLink><BotaoLink href={`?ano=${ano + 1}${caixa ? "&visao=mesmo-mes" : ""}`}>{ano + 1}</BotaoLink><Imprimir />
      </Cabecalho>
      <Abas atual={caixa ? "mesmo" : "anterior"} itens={[{ id: "anterior", texto: "Receita do mês anterior", href: `?ano=${ano}` }, { id: "mesmo", texto: "Mesmo mês", href: `?ano=${ano}&visao=mesmo-mes` }]} />
      <div className="mb-5 grid gap-3 sm:grid-cols-3"><Numero rotulo="Receita" valor={reais(tReceita)} /><Numero rotulo="Despesas e distribuição" valor={reais(tDespesa)} detalhe="Só a parte do escritório nas despesas divididas" /><Numero rotulo="Resultado" valor={reais(centavos(tReceita - tDespesa))} tom={tReceita < tDespesa ? "perigo" : "ok"} detalhe={`Meses encerrados, até ${mesCurto(comMovimento.at(-1)?.m.mes ?? `${ano}-01-01`)}`} /></div>
      <Cartao className="mb-5"><GraficoMeses dados={meses.map((m, i) => ({ mes: m.mes, receita: receitaDe(i).receita, despesas: m.despesas }))} /></Cartao>
      <Cartao semMargem>
        <table className="tabela">
          <thead><tr><th className="sticky left-0 bg-papel">Em reais</th>{meses.map((m) => <th key={m.mes} className="num">{mesCurto(m.mes)}</th>)}<th className="num">Ano</th></tr></thead>
          <tbody>
            {linha(caixa ? "Receita" : "Receita do mês anterior", (i) => receitaDe(i).receita, true)}{areas.map((a) => linha(AREAS[a], (i) => receitaDe(i).areas[a]))}
            {linha("Despesas", (i) => meses[i].despesas, true)}{grupos.map((g) => linha(GRUPOS[g], (i) => meses[i].grupos[g]))}
          </tbody>
          <tfoot><tr><td className="sticky left-0 bg-fundo">Resultado</td>{meses.map((m, i) => <td key={m.mes} className={clsx("num", saldo(i) < 0 && "text-perigo")}>{m.mes > mesAtual() ? "—" : decimal(saldo(i))}</td>)}<td className={clsx("num", tReceita < tDespesa && "text-perigo")}>{decimal(centavos(tReceita - tDespesa))}</td></tr></tfoot>
        </table>
      </Cartao>
    </>
  );
}
