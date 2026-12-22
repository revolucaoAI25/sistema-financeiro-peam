import type { Metadata } from "next";
import Link from "next/link";
import { BotaoAcao, SeletorMes } from "@/componentes/interativo";
import { BotaoLink, Cabecalho, Cartao, Etiqueta, Numero, Vazio } from "@/componentes/ui";
import { caixinhas, equipe, recebimentosDoMes } from "@/lib/dados";
import { dataCurta, lerMes, nomeMes, porcento, reais, soma } from "@/lib/formato";
import { AREAS, CLASSIFICACOES, FORMAS, type Area } from "@/lib/rotulos";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { excluirRecebimento } from "../lancar/acoes";

export const metadata: Metadata = { title: "Receita do mês" };

export default async function Pagina({ searchParams }: PageProps<"/receita">) {
  const mes = lerMes((await searchParams).mes);
  const [u, lista, eq, cx] = await Promise.all([exigirUsuario(), recebimentosDoMes(mes), equipe(), caixinhas()]);
  const sigla = new Map([...eq, ...cx].map((x) => [x.id, x.sigla]));
  const conta = lista.filter((r) => r.conta_receita);
  const semNota = lista.filter((r) => !r.nota_id && !r.recibo);
  const total = soma(conta, (r) => r.valor);
  const areas = (Object.keys(AREAS) as Area[]).filter((a) => lista.some((r) => r.area === a));
  return (
    <>
      <Cabecalho titulo="Receita do mês" descricao="Pelo dia em que o dinheiro caiu na conta.">
        <SeletorMes mes={mes} />
        <BotaoLink href={`/api/planilhas/receita?mes=${mes.slice(0, 7)}`} prefetch={false}>Baixar Excel</BotaoLink>
        {podeLancar(u) && <BotaoLink href="/lancar" estilo="primario">Lançar recebimento</BotaoLink>}
      </Cabecalho>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Numero rotulo={`Receita de ${nomeMes(mes).toLowerCase()}`} valor={reais(total)} detalhe={`${conta.length} recebimentos de ${new Set(conta.map((r) => r.cliente_id)).size} clientes`} />
        {areas.slice(0, 3).map((a) => { const v = soma(conta.filter((r) => r.area === a), (r) => r.valor); return <Numero key={a} rotulo={AREAS[a]} valor={reais(v)} detalhe={total ? `${porcento(v / total, 1)} do mês` : undefined} />; })}
      </div>
      {semNota.length > 0 && <p className="mb-4 text-sm"><Link className="elo" href="/notas">{semNota.length === 1 ? "1 recebimento ainda sem nota ou recibo" : `${semNota.length} recebimentos ainda sem nota ou recibo`}</Link></p>}
      {!lista.length && <Cartao><Vazio>Nenhum recebimento em {nomeMes(mes).toLowerCase()}.</Vazio></Cartao>}
      <div className="space-y-5">
        {areas.map((a) => {
          const rs = lista.filter((r) => r.area === a);
          return (
            <Cartao key={a} titulo={AREAS[a]} semMargem>
              <table className="tabela">
                <thead><tr><th>Data</th><th>Cliente</th><th>Distribuição</th><th>Forma</th><th>Nota</th><th className="num">Valor</th><th /></tr></thead>
                <tbody>
                  {rs.map((r) => (
                    <tr key={r.id}>
                      <td className="tabular-nums">{dataCurta(r.data)}</td>
                      <td><Link className="elo" href={`/clientes/${r.cliente_id}`}>{r.clientes.nome}</Link><span className="block text-xs text-apagado">{CLASSIFICACOES[r.classificacao as "honorarios"]}{r.observacao && ` · ${r.observacao}`}</span></td>
                      <td className="text-[13px] text-texto">
                        {r.recebimento_distribuicao.map((d) => `${sigla.get(d.profissional_id ?? d.caixinha_id ?? "")} ${porcento(d.percentual)}`).join(" · ") || "Só escritório"}
                        {r.recebimento_repasses.map((x) => <span key={x.favorecido} className="block text-xs text-apagado">Repasse a {x.favorecido}: {reais(x.valor)}</span>)}
                      </td>
                      <td>{FORMAS[r.forma as "pix"]}</td>
                      <td>{r.notas ? `NF ${r.notas.numero}` : r.recibo ? "Recibo" : <Etiqueta tom="aviso">Emitir</Etiqueta>}</td>
                      <td className="num font-medium">{reais(r.valor)}{!r.conta_receita && <span className="block text-xs font-normal text-apagado">não soma no mês</span>}{!r.conta_comissao && <span className="block text-xs font-normal text-apagado">sem comissão</span>}</td>
                      <td className="num">{podeLancar(u) && <><BotaoLink pequeno estilo="discreto" href={`/lancar?id=${r.id}`}>Editar</BotaoLink><BotaoAcao acao={excluirRecebimento} dados={{ id: r.id }} estilo="discreto" confirmar={`Excluir o recebimento de ${reais(r.valor)} de ${r.clientes.nome}?`}>Excluir</BotaoAcao></>}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><td colSpan={5}>Total {AREAS[a].toLowerCase()}</td><td className="num">{reais(soma(rs.filter((r) => r.conta_receita), (r) => r.valor))}</td><td /></tr></tfoot>
              </table>
            </Cartao>
          );
        })}
      </div>
    </>
  );
}
