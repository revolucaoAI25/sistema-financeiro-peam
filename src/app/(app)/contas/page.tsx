import clsx from "clsx";
import type { Metadata } from "next";
import Link from "next/link";
import { BotaoAcao, Dialogo, Formulario, SeletorMes } from "@/componentes/interativo";
import { BotaoLink, Cabecalho, Campo, Cartao, Etiqueta, Moeda, Selecao, Texto, Vazio } from "@/componentes/ui";
import { contas, movimentosDa, saldoEm } from "@/lib/dados";
import { centavos, data, dataCurta, fimDoMes, hoje, lerMes, nomeMes, reais, soma, somaDias } from "@/lib/formato";
import { exigirUsuario, podeLancar } from "@/lib/sessao";
import { excluirMovimento, lancarMovimento, transferir } from "./acoes";

export const metadata: Metadata = { title: "Contas e caixa" };

export default async function Pagina({ searchParams }: PageProps<"/contas">) {
  const p = await searchParams;
  const mes = lerMes(p.mes);
  const [u, todasContas] = await Promise.all([exigirUsuario(), contas()]);
  const ativas = todasContas.filter((x) => x.ativo);
  const conta = ativas.find((x) => x.id === p.conta) ?? ativas[0];
  if (!conta) return <><Cabecalho titulo="Contas e caixa" /><Cartao><Vazio acao={<BotaoLink href="/configuracoes?aba=contas">Cadastrar conta</BotaoLink>}>Cadastre as contas do escritório e o caixa em dinheiro.</Vazio></Cartao></>;
  const [movimentos, anterior] = await Promise.all([movimentosDa(conta.id, mes, fimDoMes(mes)), saldoEm(conta, somaDias(mes, -1))]);
  // Se a conta começou no meio do mês, o saldo inicial entra no dia em que foi informado.
  const comecaAqui = conta.data_saldo > somaDias(mes, -1) && conta.data_saldo <= fimDoMes(mes);
  const abertura = comecaAqui ? conta.saldo_inicial : anterior;
  const validos = movimentos.filter((m) => m.data >= conta.data_saldo);
  const saldos = validos.reduce<number[]>((l, m) => [...l, centavos((l.at(-1) ?? abertura) + m.valor)], []);
  const opcoes = ativas.map((x) => ({ valor: x.id, texto: x.nome }));
  const pode = podeLancar(u);
  const h = hoje();
  return (
    <>
      <Cabecalho titulo="Contas e caixa" descricao="Tudo que entrou e saiu, na ordem em que aconteceu.">
        <SeletorMes mes={mes} />
        <BotaoLink href={`/api/planilhas/espelho?conta=${conta.id}&mes=${mes.slice(0, 7)}`} prefetch={false}>Espelho em Excel</BotaoLink>
        {pode && <>
          <Dialogo botao="Outro movimento" titulo="Outro movimento"><Formulario acao={lancarMovimento}>
            <p className="mb-4 text-sm text-texto">Para o que não é receita, despesa nem custa de cliente. Exemplo: aporte ou devolução.</p>
            <div className="grid gap-4 sm:grid-cols-2"><Campo rotulo="Conta"><Selecao name="conta_id" opcoes={opcoes} defaultValue={conta.id} /></Campo><Campo rotulo="Entrou ou saiu"><Selecao name="sentido" opcoes={{ entrada: "Entrou", saida: "Saiu" }} /></Campo><Campo rotulo="Data"><Texto name="data" type="date" required defaultValue={h} /></Campo><Campo rotulo="Valor"><Moeda name="valor" required /></Campo><Campo rotulo="Descrição"><Texto name="descricao" required /></Campo><Campo rotulo="Favorecido"><Texto name="favorecido" /></Campo></div>
          </Formulario></Dialogo>
          {ativas.length > 1 && <Dialogo botao="Transferir" titulo="Transferência entre contas"><Formulario acao={transferir} enviar="Transferir">
            <div className="grid gap-4 sm:grid-cols-2"><Campo rotulo="Sai de"><Selecao name="origem" opcoes={opcoes} defaultValue={conta.id} /></Campo><Campo rotulo="Entra em"><Selecao name="destino" opcoes={opcoes} defaultValue={ativas.find((x) => x.id !== conta.id)?.id} /></Campo><Campo rotulo="Data"><Texto name="data" type="date" required defaultValue={h} /></Campo><Campo rotulo="Valor"><Moeda name="valor" required /></Campo><Campo rotulo="Descrição" className="sm:col-span-2"><Texto name="descricao" required defaultValue="Transferência entre contas" /></Campo></div>
          </Formulario></Dialogo>}
        </>}
      </Cabecalho>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {ativas.map((x) => (
          <Link key={x.id} href={`?conta=${x.id}&mes=${mes.slice(0, 7)}`} scroll={false} aria-current={x.id === conta.id ? "true" : undefined} className={clsx("cartao px-4 py-3.5", x.id === conta.id ? "border-verde-vivo bg-verde-claro/50" : "hover:border-verde-vivo/50")}>
            <p className="text-[13px] text-texto">{x.nome}</p><p className={clsx("mt-1 text-xl font-semibold tabular-nums", x.saldo < 0 && "text-perigo")}>{reais(x.saldo)}</p>
            <p className="mt-0.5 text-[13px] text-apagado">{x.pendentes ? `${x.pendentes} linhas do extrato a conciliar` : x.numero ? `Ag. ${x.agencia ?? "-"} · ${x.numero}` : x.tipo === "caixa" ? "Dinheiro em espécie" : x.banco ?? ""}</p>
          </Link>
        ))}
      </div>
      <Cartao titulo={`${conta.nome} em ${nomeMes(mes).toLowerCase()}`} semMargem>
        <table className="tabela">
          <thead><tr><th>Data</th><th>Favorecido</th><th>Descrição</th><th>Categoria</th><th className="num">Valor</th><th className="num">Saldo</th><th /></tr></thead>
          <tbody>
            <tr><td className="tabular-nums">{dataCurta(comecaAqui ? conta.data_saldo : mes)}</td><td colSpan={4} className="text-texto">Saldo {comecaAqui ? "inicial informado" : "anterior"}</td><td className="num">{reais(abertura)}</td><td /></tr>
            {validos.map((m, i) => (
              <tr key={m.id}>
                <td className="tabular-nums">{dataCurta(m.data)}</td><td className="font-medium">{m.recebimento_id && pode ? <Link className="elo" href={`/lancar?id=${m.recebimento_id}`}>{m.favorecido}</Link> : m.favorecido}</td><td className="text-texto">{m.descricao}</td><td className="text-texto">{m.categoria}</td>
                <td className={clsx("num font-medium", m.valor > 0 && "text-ok")}>{reais(m.valor)}</td><td className="num text-texto">{reais(saldos[i])}</td>
                <td className="num">{m.extrato_linha_id ? <Etiqueta tom="ok">Conciliado</Etiqueta> : pode && !m.recebimento_id && !m.despesa_id && !m.custa_id && !m.parceiro_id ? <BotaoAcao acao={excluirMovimento} dados={{ id: m.id }} estilo="discreto" confirmar={m.transferencia_id ? "Excluir a transferência das duas contas?" : "Excluir este movimento?"}>Excluir</BotaoAcao> : null}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><td colSpan={4}>Entrou {reais(soma(validos.filter((m) => m.valor > 0), (m) => m.valor))} · saiu {reais(Math.abs(soma(validos.filter((m) => m.valor < 0), (m) => m.valor)))}</td><td className="num">{reais(soma(validos, (m) => m.valor))}</td><td className="num">{reais(saldos.at(-1) ?? abertura)}</td><td /></tr></tfoot>
        </table>
        {movimentos.length > validos.length && <p className="px-4 py-3 text-sm text-latao">{movimentos.length - validos.length} lançamentos são anteriores ao saldo inicial ({data(conta.data_saldo)}) e não entram no saldo.</p>}
      </Cartao>
    </>
  );
}
